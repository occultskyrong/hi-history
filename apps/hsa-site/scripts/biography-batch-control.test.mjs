#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(os.tmpdir(), 'hsa-bio-batch-control-'));
const script = path.resolve(import.meta.dirname, 'biography-batch-control.mjs');
const batchDir = path.join(root, 'docs/传记任务清单/batch');
mkdirSync(batchDir, { recursive: true });
writeFileSync(path.join(batchDir, '01-xia-p01.json'), JSON.stringify({ batch: '01-xia-p01', people: [{ slug: 'sample-person', canonicalId: 7000001 }, { slug: 'promoted-person', canonicalId: 7000002 }] }));
writeFileSync(path.join(batchDir, '02-shang-p01.json'), JSON.stringify({ batch: '02-shang-p01', people: [{ slug: 'other-person', canonicalId: 7000003 }] }));
const poolBatches = Array.from({ length: 8 }, (_, index) => {
  const batch = `${String(index + 3).padStart(2, '0')}-pool-p01`;
  const slug = `pool-person-${index + 1}`;
  writeFileSync(path.join(batchDir, `${batch}.json`), JSON.stringify({ batch, people: [{ slug, canonicalId: 7010001 + index }] }));
  return { batch, slug };
});

function run(...args) {
  return JSON.parse(execFileSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' }));
}

function fails(...args) {
  const result = spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, `${args.join(' ')} should fail`);
  return JSON.parse(result.stdout);
}

function runConcurrent(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, '--root', root, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => {
      try {
        resolve({ status, payload: JSON.parse(stdout), stderr });
      } catch (error) {
        reject(new Error(`invalid concurrent output (${status}): ${stdout}\n${stderr}`, { cause: error }));
      }
    });
  });
}

function assertNoPoolTokenLeak(payload, tokens, label) {
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('probeLeaseToken'), false, `${label} must not expose the internal probe token field`);
  for (const token of tokens) assert.equal(serialized.includes(token), false, `${label} must not expose another lease token`);
}

function assertNoOwnerTokenLeak(payload, token, label) {
  assert.equal(JSON.stringify(payload).includes(token), false, `${label} must not expose the occupying owner token`);
  assert.equal(Object.hasOwn(payload.owner || {}, 'token'), false, `${label} owner snapshot must not include token`);
}

try {
  const first = run('claim', '--batch', '01-xia-p01');
  assert.equal(first.ok, true);
  assert.equal(first.state.status, 'running');

  const occupied = fails('claim', '--batch', '01-xia-p01');
  assert.equal(occupied.error, 'batch-occupied');
  assertNoOwnerTokenLeak(occupied, first.ownerToken, 'batch-occupied');

  const secondBatch = run('claim', '--batch', '02-shang-p01');
  assert.equal(secondBatch.ok, true, 'different batches may run concurrently');

  // The public pool is shared across batches: acquire must be atomic, capacity
  // constrained, and its 429 circuit must drain before a single half-open probe.
  const poolOwners = new Map(poolBatches.map(({ batch }) => [batch, run('claim', '--batch', batch).ownerToken]));
  const t0 = '2026-09-16T00:00:00.000Z';
  const corruptMutationLock = path.join(root, 'out/biography-batches/.locks/pool-mutation');
  mkdirSync(corruptMutationLock, { recursive: true });
  const mutationCorrupt = fails('pool-acquire', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch), '--slug', poolBatches[0].slug, '--now', t0);
  assert.equal(mutationCorrupt.error, 'invalid-request');
  assert.match(mutationCorrupt.message, /^lock-corrupt:/);
  assert.deepEqual(readdirSync(corruptMutationLock), [], 'persistent pool mutation lock must remain untouched');
  rmSync(corruptMutationLock, { recursive: true, force: false });
  const poolStatus = run('pool-status', '--now', t0);
  assert.equal(poolStatus.state.capacity, 5);
  assert.equal(poolStatus.state.circuit.state, 'closed');
  assertNoPoolTokenLeak(poolStatus, [], 'empty pool-status');
  const leases = poolBatches.slice(0, 5).map(({ batch, slug }) => run('pool-acquire', '--batch', batch, '--owner', poolOwners.get(batch), '--slug', slug, '--now', t0));
  assert.equal(leases[0].state.leases.find((lease) => lease.batch === poolBatches[0].batch && lease.slug === poolBatches[0].slug).status, 'reserved');
  assertNoPoolTokenLeak(leases[4], leases.slice(0, 4).map((lease) => lease.leaseToken), 'pool-acquire');
  assert.equal(JSON.stringify(leases[4]).split(leases[4].leaseToken).length - 1, 1, 'pool-acquire returns only its own capability token at top level');
  const rawPoolState = JSON.parse(readFileSync(path.join(root, 'out/biography-batches/pool-state.json'), 'utf8'));
  assert.equal(rawPoolState.leases[leases[0].leaseToken].status, 'reserved', 'internal disk state retains lease tokens for coordination');
  const releaseWithLeases = fails('release', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch));
  assert.equal(releaseWithLeases.error, 'pool-leases-present');
  assertNoPoolTokenLeak(releaseWithLeases, leases.map((lease) => lease.leaseToken), 'pool-leases-present');
  for (const outcome of ['success', 'failed', 'rate-limited']) {
    assert.equal(fails('pool-release', '--batch', poolBatches[0].batch, '--slug', poolBatches[0].slug, '--lease', leases[0].leaseToken, '--outcome', outcome, '--now', t0).error, 'invalid-reserved-outcome');
  }
  assert.equal(fails('pool-acquire', '--batch', poolBatches[5].batch, '--owner', poolOwners.get(poolBatches[5].batch), '--slug', poolBatches[5].slug, '--now', t0).error, 'pool-capacity');
  assert.equal(fails('pool-acquire', '--batch', poolBatches[0].batch, '--owner', 'wrong-owner', '--slug', poolBatches[0].slug, '--now', t0).error, 'owner-mismatch');
  assert.equal(fails('pool-release', '--batch', poolBatches[0].batch, '--slug', poolBatches[0].slug, '--lease', 'wrong-lease', '--outcome', 'success', '--now', t0).error, 'lease-mismatch');
  const startedA = run('pool-start', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch), '--slug', poolBatches[0].slug, '--lease', leases[0].leaseToken, '--now', t0);
  const startedC = run('pool-start', '--batch', poolBatches[2].batch, '--owner', poolOwners.get(poolBatches[2].batch), '--slug', poolBatches[2].slug, '--lease', leases[2].leaseToken, '--now', t0);
  assert.equal(startedA.status, 'running');
  assert.equal(startedC.status, 'running');
  assertNoPoolTokenLeak(startedA, leases.map((lease) => lease.leaseToken), 'pool-start');
  const rateLimitedRelease = run('pool-release', '--batch', poolBatches[0].batch, '--slug', poolBatches[0].slug, '--lease', leases[0].leaseToken, '--outcome', 'rate-limited', '--now', t0);
  assertNoPoolTokenLeak(rateLimitedRelease, leases.map((lease) => lease.leaseToken), 'pool-release');
  const blockedStart = fails('pool-start', '--batch', poolBatches[1].batch, '--owner', poolOwners.get(poolBatches[1].batch), '--slug', poolBatches[1].slug, '--lease', leases[1].leaseToken, '--now', t0);
  assert.equal(blockedStart.error, 'pool-rate-limited', 'a reserved lease may not spawn after another running lease opens the circuit');
  assertNoPoolTokenLeak(blockedStart, leases.map((lease) => lease.leaseToken), 'pool-start rejection');
  run('pool-release', '--batch', poolBatches[1].batch, '--slug', poolBatches[1].slug, '--lease', leases[1].leaseToken, '--outcome', 'cancelled', '--now', t0);
  const opened = run('pool-status', '--now', t0);
  assert.equal(opened.state.circuit.state, 'open');
  assert.equal(opened.state.circuit.consecutiveRateLimits, 1);
  assert.equal(opened.state.activeCount, 3, 'existing reserved/running leases remain available for cleanup');
  assertNoPoolTokenLeak(opened, leases.map((lease) => lease.leaseToken), 'pool-status');
  assert.equal(fails('pool-acquire', '--batch', poolBatches[5].batch, '--owner', poolOwners.get(poolBatches[5].batch), '--slug', poolBatches[5].slug, '--now', t0).error, 'pool-rate-limited');
  assert.equal(fails('pool-acquire', '--batch', poolBatches[5].batch, '--owner', poolOwners.get(poolBatches[5].batch), '--slug', poolBatches[5].slug, '--now', '2026-09-16T00:01:01.000Z').error, 'pool-draining');
  run('pool-release', '--batch', poolBatches[2].batch, '--slug', poolBatches[2].slug, '--lease', leases[2].leaseToken, '--outcome', 'success', '--now', '2026-09-16T00:00:10.000Z');
  for (let index = 3; index < leases.length; index += 1) {
    const { batch, slug } = poolBatches[index];
    run('pool-release', '--batch', batch, '--slug', slug, '--lease', leases[index].leaseToken, '--outcome', 'cancelled', '--now', '2026-09-16T00:00:10.000Z');
  }
  const probeTime = '2026-09-16T00:01:01.000Z';
  const probes = await Promise.all(poolBatches.map(({ batch, slug }) => runConcurrent('pool-acquire', '--batch', batch, '--owner', poolOwners.get(batch), '--slug', slug, '--now', probeTime)));
  const probeWinners = probes.filter((result) => result.status === 0 && result.payload.ok);
  assert.equal(probeWinners.length, 1, 'only one contender may receive the half-open probe');
  assert.ok(probes.filter((result) => result.status !== 0).every((result) => result.payload.error === 'pool-half-open'), 'lock contention must resolve to business half-open rejection, not pool-busy');
  const cancelledProbe = probeWinners[0].payload;
  assertNoPoolTokenLeak(run('pool-status', '--now', probeTime), [cancelledProbe.leaseToken], 'half-open pool-status');
  run('pool-release', '--batch', cancelledProbe.batch, '--slug', cancelledProbe.slug, '--lease', cancelledProbe.leaseToken, '--outcome', 'cancelled', '--now', probeTime);
  assert.equal(run('pool-status', '--now', probeTime).state.circuit.state, 'open', 'a reserved probe cancellation is not recovery evidence');
  const runningCancelledProbe = run('pool-acquire', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch), '--slug', poolBatches[0].slug, '--now', probeTime);
  assert.equal(runningCancelledProbe.probe, true, 'a cancelled probe immediately permits one replacement probe after the original cooldown');
  assert.equal(run('pool-start', '--batch', runningCancelledProbe.batch, '--owner', poolOwners.get(runningCancelledProbe.batch), '--slug', runningCancelledProbe.slug, '--lease', runningCancelledProbe.leaseToken, '--now', probeTime).status, 'running');
  run('pool-release', '--batch', runningCancelledProbe.batch, '--slug', runningCancelledProbe.slug, '--lease', runningCancelledProbe.leaseToken, '--outcome', 'cancelled', '--now', probeTime);
  assert.equal(run('pool-status', '--now', probeTime).state.circuit.state, 'open', 'a cancelled running probe is not recovery evidence either');
  const probe = run('pool-acquire', '--batch', poolBatches[1].batch, '--owner', poolOwners.get(poolBatches[1].batch), '--slug', poolBatches[1].slug, '--now', probeTime);
  assert.equal(run('pool-start', '--batch', probe.batch, '--owner', poolOwners.get(probe.batch), '--slug', probe.slug, '--lease', probe.leaseToken, '--now', probeTime).status, 'running', 'the replacement unique probe must start normally before spawn');
  run('pool-release', '--batch', probe.batch, '--slug', probe.slug, '--lease', probe.leaseToken, '--outcome', 'success', '--now', probeTime);
  assert.equal(run('pool-status', '--now', probeTime).state.circuit.state, 'closed', 'only a running successful probe restores capacity');
  const releaseCheck = poolBatches[7];
  const releaseCheckLease = run('pool-acquire', '--batch', releaseCheck.batch, '--owner', poolOwners.get(releaseCheck.batch), '--slug', releaseCheck.slug, '--now', probeTime);
  assert.equal(fails('release', '--batch', releaseCheck.batch, '--owner', poolOwners.get(releaseCheck.batch)).error, 'pool-leases-present');
  run('pool-release', '--batch', releaseCheck.batch, '--slug', releaseCheck.slug, '--lease', releaseCheckLease.leaseToken, '--outcome', 'cancelled', '--now', probeTime);
  run('release', '--batch', releaseCheck.batch, '--owner', poolOwners.get(releaseCheck.batch));
  poolOwners.delete(releaseCheck.batch);
  const restored = poolBatches.slice(0, 5).map(({ batch, slug }) => run('pool-acquire', '--batch', batch, '--owner', poolOwners.get(batch), '--slug', slug, '--now', '2026-09-16T00:01:02.000Z'));
  assert.equal(fails('pool-acquire', '--batch', poolBatches[5].batch, '--owner', poolOwners.get(poolBatches[5].batch), '--slug', poolBatches[5].slug, '--now', '2026-09-16T00:01:02.000Z').error, 'pool-capacity');
  for (let index = 0; index < restored.length; index += 1) {
    const { batch, slug } = poolBatches[index];
    run('pool-start', '--batch', batch, '--owner', poolOwners.get(batch), '--slug', slug, '--lease', restored[index].leaseToken, '--now', '2026-09-16T00:01:02.000Z');
    run('pool-release', '--batch', batch, '--slug', slug, '--lease', restored[index].leaseToken, '--outcome', 'success', '--now', '2026-09-16T00:01:03.000Z');
  }
  const secondOpenLease = run('pool-acquire', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch), '--slug', poolBatches[0].slug, '--now', '2026-09-16T00:02:00.000Z');
  run('pool-start', '--batch', poolBatches[0].batch, '--owner', poolOwners.get(poolBatches[0].batch), '--slug', poolBatches[0].slug, '--lease', secondOpenLease.leaseToken, '--now', '2026-09-16T00:02:00.000Z');
  run('pool-release', '--batch', poolBatches[0].batch, '--slug', poolBatches[0].slug, '--lease', secondOpenLease.leaseToken, '--outcome', 'rate-limited', '--now', '2026-09-16T00:02:00.000Z');
  const secondProbe = run('pool-acquire', '--batch', poolBatches[1].batch, '--owner', poolOwners.get(poolBatches[1].batch), '--slug', poolBatches[1].slug, '--now', '2026-09-16T00:03:01.000Z');
  run('pool-start', '--batch', poolBatches[1].batch, '--owner', poolOwners.get(poolBatches[1].batch), '--slug', poolBatches[1].slug, '--lease', secondProbe.leaseToken, '--now', '2026-09-16T00:03:01.000Z');
  run('pool-release', '--batch', poolBatches[1].batch, '--slug', poolBatches[1].slug, '--lease', secondProbe.leaseToken, '--outcome', 'rate-limited', '--retry-after-seconds', '300', '--now', '2026-09-16T00:03:01.000Z');
  const reopened = run('pool-status', '--now', '2026-09-16T00:03:01.000Z');
  assert.equal(reopened.state.circuit.state, 'open');
  assert.equal(reopened.state.circuit.consecutiveRateLimits, 2, 'a rate-limited probe extends the circuit backoff');
  assert.ok(Date.parse(reopened.state.circuit.blockedUntil) >= Date.parse('2026-09-16T00:08:01.000Z'), 'legal Retry-After extends exponential backoff');
  const poolRoot = path.join(root, 'out/biography-batches');
  assert.deepEqual(readdirSync(poolRoot, { recursive: true }).filter((name) => String(name).includes('.tmp-') || String(name).includes('.claim-')), [], 'atomic pool writes and mutation locks leave no temp files');

  const integration = run('claim-integration');
  assert.equal(integration.ok, true);
  const integrationOccupied = fails('claim-integration');
  assert.equal(integrationOccupied.error, 'integration-occupied');
  assertNoOwnerTokenLeak(integrationOccupied, integration.ownerToken, 'integration-occupied');
  assert.equal(fails('release', '--batch', '01-xia-p01', '--owner', 'wrong-owner').error, 'owner-mismatch');

  const person = run('claim-person', '--batch', '01-xia-p01', '--batch-owner', first.ownerToken, '--slug', 'sample-person');
  assert.equal(person.ok, true);
  const personOccupied = fails('claim-person', '--batch', '01-xia-p01', '--batch-owner', first.ownerToken, '--slug', 'sample-person');
  assert.equal(personOccupied.error, 'person-occupied');
  assertNoOwnerTokenLeak(personOccupied, person.ownerToken, 'person-occupied');
  assert.equal(fails('release-person', '--batch', '01-xia-p01', '--slug', 'sample-person', '--owner', 'wrong-owner').error, 'owner-mismatch');
  run('release-person', '--batch', '01-xia-p01', '--slug', 'sample-person', '--owner', person.ownerToken);
  const staged = run('state', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--slug', 'sample-person', '--status', 'staged');
  assert.equal(staged.state.people['sample-person'].status, 'staged');
  const stateFile = path.join(root, 'out/biography-batches/01-xia-p01/state.json');
  assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).people['sample-person'].status, 'staged');
  assert.deepEqual(readdirSync(path.dirname(stateFile)).filter((name) => name.includes('.tmp-')), [], 'atomic state writes leave no temp files');

  const stagedPerson = path.join(root, 'out/biography-batches/01-xia-p01/promoted-person');
  mkdirSync(stagedPerson, { recursive: true });
  for (const file of ['biography.json', 'life-entries.json', 'claims.json', 'citations.json', 'sources.json']) {
    writeFileSync(path.join(stagedPerson, file), file === 'biography.json' ? '{"personId":7000002,"personSlug":"promoted-person"}\n' : '{}\n');
  }
  const stagedPersonLock = run('claim-person', '--batch', '01-xia-p01', '--batch-owner', first.ownerToken, '--slug', 'promoted-person');
  run('release-person', '--batch', '01-xia-p01', '--slug', 'promoted-person', '--owner', stagedPersonLock.ownerToken);
  run('state', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--slug', 'promoted-person', '--status', 'staged');
  const promoted = run('promote', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--slug', 'promoted-person');
  assert.equal(promoted.ok, true);
  assert.equal(run('promote', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--slug', 'promoted-person').idempotent, true);
  assert.equal(readFileSync(path.join(stagedPerson, 'biography.json'), 'utf8'), '{"personId":7000002,"personSlug":"promoted-person"}\n', 'promote keeps staged data for diagnostics and retry');

  const stagedSample = path.join(root, 'out/biography-batches/01-xia-p01/sample-person');
  mkdirSync(stagedSample, { recursive: true });
  for (const file of ['biography.json', 'life-entries.json', 'claims.json', 'citations.json', 'sources.json']) {
    writeFileSync(path.join(stagedSample, file), file === 'biography.json' ? '{"personId":7000001,"personSlug":"sample-person"}\n' : '{}\n');
  }
  run('promote', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--slug', 'sample-person');
  const integrationFailure = run('state', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--status', 'failed', '--error', 'gate failed');
  assert.equal(integrationFailure.state.integrationError, 'gate failed');
  run('state', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--slug', 'promoted-person', '--status', 'integrated');
  const integrated = run('state', '--batch', '01-xia-p01', '--owner', first.ownerToken, '--integration-owner', integration.ownerToken, '--slug', 'sample-person', '--status', 'integrated');
  assert.equal(integrated.state.status, 'integrated');
  assert.equal('integrationError' in integrated.state, false, 'successful completion clears an earlier integration error');

  run('release-integration', '--owner', integration.ownerToken);
  const other = run('claim-person', '--batch', '02-shang-p01', '--batch-owner', secondBatch.ownerToken, '--slug', 'other-person');
  run('release-person', '--batch', '02-shang-p01', '--slug', 'other-person', '--owner', other.ownerToken);
  run('release', '--batch', '02-shang-p01', '--owner', secondBatch.ownerToken);
  const resumed = run('claim', '--batch', '02-shang-p01');
  assert.equal(resumed.state.people['other-person'].attempt, 1, 'claim preserves prior person state for resumption');
  run('release', '--batch', '02-shang-p01', '--owner', resumed.ownerToken);
  run('release', '--batch', '01-xia-p01', '--owner', first.ownerToken);
  for (const { batch } of poolBatches) if (poolOwners.has(batch)) run('release', '--batch', batch, '--owner', poolOwners.get(batch));

  // Regression: exposing an empty lock directory before owner.json existed used to
  // make losing claimants fail with lock-corrupt. Every race must now have exactly
  // one winner and only normal batch-occupied losers.
  for (let round = 0; round < 12; round += 1) {
    const batch = `90-race-${String(round).padStart(2, '0')}`;
    writeFileSync(path.join(batchDir, `${batch}.json`), JSON.stringify({ batch, people: [] }));
    const results = await Promise.all(Array.from({ length: 8 }, () => runConcurrent('claim', '--batch', batch)));
    const winners = results.filter((result) => result.status === 0 && result.payload.ok === true);
    const losers = results.filter((result) => result.status !== 0 && result.payload.error === 'batch-occupied');
    assert.equal(winners.length, 1, `${batch} must have exactly one claim winner`);
    assert.equal(losers.length, 7, `${batch} losers must all report batch-occupied`);
    assert.ok(results.every((result) => !String(result.payload.error).includes('lock-corrupt')), `${batch} must never expose a partial lock`);
    run('release', '--batch', batch, '--owner', winners[0].payload.ownerToken);
  }

  // A releaser must not recursively delete a just-claimed replacement lock.
  // Race an old-owner release with eight new claims repeatedly; every process
  // must emit exactly one JSON object and never surface filesystem lock errors.
  for (let round = 0; round < 32; round += 1) {
    const batch = `91-handoff-${String(round).padStart(2, '0')}`;
    writeFileSync(path.join(batchDir, `${batch}.json`), JSON.stringify({ batch, people: [] }));
    const initial = run('claim', '--batch', batch);
    const results = await Promise.all([
      runConcurrent('release', '--batch', batch, '--owner', initial.ownerToken),
      ...Array.from({ length: 8 }, () => runConcurrent('claim', '--batch', batch)),
    ]);
    assert.ok(results.every((result) => !/ENOTEMPTY|lock-corrupt|pool-busy/.test(`${result.stderr} ${result.payload.error || ''} ${result.payload.message || ''}`)), `${batch} must not expose release/claim races: ${JSON.stringify(results)}`);
    const successors = results.filter((result) => result.status === 0 && result.payload.ownerToken);
    assert.ok(successors.length <= 1, `${batch} may have at most one replacement owner`);
    const successor = successors[0]?.payload || run('claim', '--batch', batch);
    run('release', '--batch', batch, '--owner', successor.ownerToken);
    const releasedLocks = readdirSync(path.join(root, 'out/biography-batches/.locks/batches'))
      .filter((name) => name === batch || name.startsWith(`${batch}.release-`));
    assert.deepEqual(releasedLocks, [], `${batch} must leave no live lock or release tombstone`);
  }

  // The sub-agent and scheduler can both finally-release the same known token.
  // Exactly one may cross owner-check + rename; a newly claimed successor must
  // remain intact after the losing releaser observes the guard.
  for (let round = 0; round < 16; round += 1) {
    const batch = `93-double-release-${String(round).padStart(2, '0')}`;
    writeFileSync(path.join(batchDir, `${batch}.json`), JSON.stringify({ batch, people: [] }));
    const initial = run('claim', '--batch', batch);
    const results = await Promise.all([
      runConcurrent('release', '--batch', batch, '--owner', initial.ownerToken),
      runConcurrent('release', '--batch', batch, '--owner', initial.ownerToken),
      ...Array.from({ length: 8 }, () => runConcurrent('claim', '--batch', batch)),
    ]);
    assert.ok(results.every((result) => !/ENOTEMPTY|lock-corrupt|pool-busy|release-guard/.test(`${result.stderr} ${result.payload.error || ''} ${result.payload.message || ''}`)), `${batch} must not expose double-release races: ${JSON.stringify(results)}`);
    const releases = results.filter((result) => result.status === 0 && result.payload.released === true);
    assert.equal(releases.length, 1, `${batch} may release the old owner exactly once`);
    const successors = results.filter((result) => result.status === 0 && result.payload.ownerToken);
    assert.ok(successors.length <= 1, `${batch} may have at most one successor owner`);
    const successor = successors[0]?.payload || run('claim', '--batch', batch);
    assert.equal(fails('claim', '--batch', batch).error, 'batch-occupied', `${batch} successor must survive both old releasers`);
    run('release', '--batch', batch, '--owner', successor.ownerToken);
    const releasedLocks = readdirSync(path.join(root, 'out/biography-batches/.locks/batches'))
      .filter((name) => name === batch || name.startsWith(`${batch}.release-`));
    assert.deepEqual(releasedLocks, [], `${batch} must leave no live lock, guard, or tombstone`);
  }

  // A malformed lock is never deleted or silently bypassed: after all bounded
  // handoff retries it remains a diagnosable lock-corrupt failure.
  const corruptBatch = '92-persistent-corrupt';
  writeFileSync(path.join(batchDir, `${corruptBatch}.json`), JSON.stringify({ batch: corruptBatch, people: [] }));
  const corruptLock = path.join(root, 'out/biography-batches/.locks/batches', corruptBatch);
  mkdirSync(corruptLock, { recursive: true });
  const corrupt = fails('claim', '--batch', corruptBatch);
  assert.equal(corrupt.error, 'invalid-request');
  assert.match(corrupt.message, /^lock-corrupt:/);
  assert.deepEqual(readdirSync(corruptLock), [], 'persistent malformed lock must remain untouched');
  console.log('biography batch control tests passed');
} finally {
  rmSync(root, { recursive: true, force: true });
}
