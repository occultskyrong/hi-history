#!/usr/bin/env node
// Offline coordination primitive for one biography task-list batch. It deliberately
// never steals or force-removes locks: an operator must retain the owner token.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_FILES = ['biography.json', 'life-entries.json', 'claims.json', 'citations.json', 'sources.json'];
const STATES = new Set(['pending', 'running', 'staged', 'integrated', 'failed']);
const POOL_CAPACITY = 5;
const POOL_OUTCOMES = new Set(['success', 'failed', 'cancelled', 'rate-limited']);
const POOL_MUTATION_WAIT_MS = 2_000;

class ControlledFailure extends Error {}

function fail(error, details = {}) {
  process.stdout.write(`${JSON.stringify({ ok: false, error, ...details })}\n`);
  throw new ControlledFailure(error);
}

function parseArgs(argv) {
  const options = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) positional.push(value);
    else {
      const key = value.slice(2);
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) throw new Error(`missing value for --${key}`);
      options[key] = next;
      index += 1;
    }
  }
  return { command: positional[0], options };
}

function requireValue(options, key) {
  if (!options[key]) throw new Error(`--${key} is required`);
  return options[key];
}

function safeSegment(value, label) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(value)) throw new Error(`invalid ${label}`);
  return value;
}

function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.tmp-${process.pid}-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function readOwner(lockPath) {
  const ownerFile = path.join(lockPath, 'owner.json');
  if (!fs.existsSync(ownerFile)) throw new Error(`lock-corrupt:${lockPath}`);
  try {
    const owner = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
    if (!owner || typeof owner.token !== 'string' || !owner.token) throw new Error('missing token');
    return owner;
  } catch {
    throw new Error(`lock-corrupt:${lockPath}`);
  }
}

function ownerSnapshot(owner) {
  return {
    kind: owner.kind,
    ...(owner.batch ? { batch: owner.batch } : {}),
    ...(owner.slug ? { slug: owner.slug } : {}),
    claimedAt: owner.claimedAt,
  };
}

function claimLock(lockPath, owner) {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const temporary = `${lockPath}.claim-${process.pid}-${crypto.randomUUID()}`;
  try {
    fs.mkdirSync(temporary);
    atomicJson(path.join(temporary, 'owner.json'), owner);
    try {
      // owner.json is complete before this atomic directory rename exposes the lock.
      fs.renameSync(temporary, lockPath);
    } catch (error) {
      if (['EEXIST', 'ENOTEMPTY'].includes(error.code)) return null;
      throw error;
    }
    return owner;
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function claimOrReadOwner(lockPath, owner) {
  // A release can rename the old lock away after our failed rename, and a new
  // claimant can recreate it before we inspect owner.json. Treat every
  // lock-corrupt read as a short handoff retry; only a persistent malformed
  // directory is reported as corruption. Never delete or repair that lock.
  let lastCorrupt = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (fs.existsSync(lockPath)) {
      try {
        return { claimed: false, owner: readOwner(lockPath) };
      } catch (error) {
        if (error.message.startsWith('lock-corrupt:')) {
          lastCorrupt = error;
          waitBriefly(2 + crypto.randomInt(5));
          continue;
        }
        throw error;
      }
    }
    if (claimLock(lockPath, owner)) return { claimed: true, owner };
    // Another claimant created the lock between the absence check and our
    // rename. Re-enter through the owner-read branch rather than replacing it.
    waitBriefly(2 + crypto.randomInt(5));
  }
  throw lastCorrupt || new Error(`lock-handoff-contended:${lockPath}`);
}

function releaseLock(lockPath, token) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const guard = `${lockPath}.release-guard-${tokenHash}`;
  try {
    fs.mkdirSync(guard);
  } catch (error) {
    // A second releaser with this same capability must never race the first
    // through owner verification and rename. Unknown/stale guards are left for
    // their known owner or an operator; never remove them speculatively.
    if (['EEXIST', 'ENOTEMPTY'].includes(error.code)) return false;
    throw error;
  }
  try {
    const owner = readOwner(lockPath);
    if (owner.token !== token) return false;
    // Never recursively remove the live lock path. A claimant may atomically
    // replace that name as soon as this owner relinquishes it; renaming first
    // gives this releaser a private tombstone it alone may delete.
    const tombstone = `${lockPath}.release-${process.pid}-${crypto.randomUUID()}`;
    fs.renameSync(lockPath, tombstone);
    fs.rmSync(tombstone, { recursive: true, force: false });
    // Deliberately do not touch lockPath here: it can now belong to a new owner.
    return true;
  } finally {
    // This process created the empty guard. Do not recursively remove it: an
    // unexpected nonempty guard is diagnosable rather than collateral damage.
    fs.rmdirSync(guard);
  }
}

function stateFor(batch, definition, stateFile) {
  const people = Object.fromEntries((definition.people || []).map((person) => [person.slug, {
    status: 'pending', attempt: 0, error: null,
  }]));
  if (!fs.existsSync(stateFile)) return { batch, status: 'pending', people, updatedAt: new Date().toISOString() };
  const previous = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  for (const [slug, person] of Object.entries(people)) {
    if (previous.people?.[slug]) people[slug] = { ...person, ...previous.people[slug] };
  }
  return { ...previous, batch, people };
}

function batchStatus(state) {
  const people = Object.values(state.people || {});
  if (people.length && people.every((person) => person.status === 'integrated')) return 'integrated';
  if (people.some((person) => person.status === 'running')) return 'running';
  if (people.some((person) => ['staged', 'promoted'].includes(person.status))) return 'staged';
  if (people.some((person) => person.status === 'failed')) return 'failed';
  return 'pending';
}

function transition(state, slug, next, error) {
  const person = state.people[slug];
  if (!person) throw new Error(`unknown person: ${slug}`);
  const allowed = {
    pending: new Set(['running', 'failed']),
    running: new Set(['staged', 'failed']),
    staged: new Set(['promoted', 'failed']),
    promoted: new Set(['integrated', 'failed']),
    failed: new Set(['running']),
    integrated: new Set(),
  };
  if (person.status !== next && !allowed[person.status].has(next)) throw new Error(`invalid state transition: ${person.status} -> ${next}`);
  person.status = next;
  if (next === 'running') person.attempt += 1;
  if (error !== undefined) person.error = error;
  state.status = batchStatus(state);
  state.updatedAt = new Date().toISOString();
  return state;
}

function timestamp(value) {
  if (value === undefined) return new Date().toISOString();
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) throw new Error('invalid --now ISO timestamp');
  return new Date(parsed).toISOString();
}

function waitBriefly(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function initialPoolState(updatedAt) {
  return {
    schemaVersion: 1,
    capacity: POOL_CAPACITY,
    circuit: {
      state: 'closed',
      consecutiveRateLimits: 0,
      openedAt: null,
      blockedUntil: null,
      source: null,
      probeLeaseToken: null,
    },
    leases: {},
    updatedAt,
  };
}

function readPoolState(file, updatedAt) {
  if (!fs.existsSync(file)) return initialPoolState(updatedAt);
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state?.schemaVersion !== 1 || state.capacity !== POOL_CAPACITY || !state.circuit || !['closed', 'open', 'half-open'].includes(state.circuit.state) || !state.leases || typeof state.leases !== 'object') throw new Error('invalid state');
    return state;
  } catch {
    throw new Error(`pool-state-corrupt:${file}`);
  }
}

function poolCircuitSnapshot(circuit) {
  const { probeLeaseToken, source, ...publicCircuit } = circuit;
  return {
    ...publicCircuit,
    // A rate-limit source is useful diagnostics, but its lease token is a
    // capability and must remain in the on-disk coordination state only.
    source: source ? { batch: source.batch, slug: source.slug } : null,
  };
}

function poolSnapshot(state) {
  return {
    schemaVersion: state.schemaVersion,
    capacity: state.capacity,
    circuit: poolCircuitSnapshot(state.circuit),
    activeCount: Object.keys(state.leases).length,
    leases: Object.values(state.leases).map(({ batch, slug, acquiredAt, startedAt, status, probe }) => ({
      batch, slug, acquiredAt, ...(startedAt ? { startedAt } : {}), status, probe,
    })),
    updatedAt: state.updatedAt,
  };
}

function claimPoolMutationLock(lockPath) {
  const deadline = Date.now() + POOL_MUTATION_WAIT_MS;
  while (true) {
    const owner = { kind: 'pool-mutation', token: crypto.randomUUID(), claimedAt: new Date().toISOString() };
    const claim = claimOrReadOwner(lockPath, owner);
    if (claim.claimed) return owner;
    if (Date.now() >= deadline) return null;
    // This is a millisecond-scale internal mutex, not a lease: bounded jitter
    // lets concurrent commands serialize instead of incorrectly reporting busy.
    waitBriefly(8 + crypto.randomInt(13));
  }
}

function releasePoolMutationLock(lockPath, owner) {
  if (!fs.existsSync(lockPath)) throw new Error('pool-mutation-lock-missing');
  if (!releaseLock(lockPath, owner.token)) throw new Error('pool-mutation-lock-owner-mismatch');
}

function circuitOpen(state, nowIso, source, retryAfterSeconds = null) {
  const nowMs = Date.parse(nowIso);
  const consecutiveRateLimits = Number(state.circuit.consecutiveRateLimits || 0) + 1;
  const exponentialSeconds = Math.min(900, 60 * (2 ** (consecutiveRateLimits - 1)));
  const cooldownSeconds = Math.max(exponentialSeconds, retryAfterSeconds || 0);
  state.circuit = {
    state: 'open',
    consecutiveRateLimits,
    openedAt: nowIso,
    blockedUntil: new Date(nowMs + cooldownSeconds * 1_000).toISOString(),
    source,
    probeLeaseToken: null,
  };
}

function circuitClosed(state) {
  state.circuit = {
    state: 'closed',
    consecutiveRateLimits: 0,
    openedAt: null,
    blockedUntil: null,
    source: null,
    probeLeaseToken: null,
  };
}

function promotedTargetMatches(target, person) {
  if (!REQUIRED_FILES.every((file) => fs.existsSync(path.join(target, file)) && fs.statSync(path.join(target, file)).isFile())) return false;
  try {
    const biography = JSON.parse(fs.readFileSync(path.join(target, 'biography.json'), 'utf8'));
    return String(biography.personId) === String(person.canonicalId) && biography.personSlug === person.slug;
  } catch {
    return false;
  }
}

function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (!command) throw new Error('command is required');
  const root = path.resolve(options.root || path.resolve(import.meta.dirname, '..'));
  const batchRoot = path.join(root, 'out/biography-batches');
  const locksRoot = path.join(batchRoot, '.locks');
  const batch = options.batch ? safeSegment(options.batch, 'batch id') : null;
  const batchFile = batch && path.join(root, 'docs/传记任务清单/batch', `${batch}.json`);
  if (batch && !fs.existsSync(batchFile)) return fail('unknown-batch', { batch });
  let definition = null;
  if (batch) {
    definition = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
    if (definition.batch !== batch || !Array.isArray(definition.people)) return fail('invalid-batch-file', { batch });
  }
  const batchLock = batch && path.join(locksRoot, 'batches', batch);
  const stateFile = batch && path.join(batchRoot, batch, 'state.json');
  const integrationLock = path.join(locksRoot, 'integration');
  const poolStateFile = path.join(batchRoot, 'pool-state.json');
  const poolMutationLock = path.join(locksRoot, 'pool-mutation');
  const now = () => new Date().toISOString();
  const output = (payload) => process.stdout.write(`${JSON.stringify({ ok: true, ...payload })}\n`);

  const withPoolMutation = (callback) => {
    const mutationOwner = claimPoolMutationLock(poolMutationLock);
    if (!mutationOwner) return fail('pool-busy');
    try {
      return callback();
    } finally {
      releasePoolMutationLock(poolMutationLock, mutationOwner);
    }
  };

  const verifyBatchOwner = () => {
    const token = requireValue(options, 'owner');
    if (!fs.existsSync(batchLock)) return fail('batch-not-claimed', { batch });
    const owner = readOwner(batchLock);
    if (owner.token !== token) return fail('owner-mismatch', { batch });
    return owner;
  };
  const verifyIntegrationOwner = () => {
    const token = requireValue(options, 'integration-owner');
    if (!fs.existsSync(integrationLock)) return fail('integration-not-claimed');
    const owner = readOwner(integrationLock);
    if (owner.token !== token) return fail('integration-owner-mismatch');
    return owner;
  };

  if (command === 'claim') {
    if (!batch) throw new Error('--batch is required');
    const owner = { kind: 'batch', batch, token: options.owner || crypto.randomUUID(), claimedAt: now() };
    const batchClaim = claimOrReadOwner(batchLock, owner);
    if (!batchClaim.claimed) return fail('batch-occupied', { batch, owner: ownerSnapshot(batchClaim.owner) });
    const state = stateFor(batch, definition, stateFile);
    state.claimedAt ||= owner.claimedAt;
    state.status = batchStatus(state) === 'pending' ? 'running' : batchStatus(state);
    state.updatedAt = now();
    atomicJson(stateFile, state);
    return output({ batch, ownerToken: owner.token, state });
  }
  if (command === 'status') {
    if (!batch) throw new Error('--batch is required');
    return output({ batch, claimed: fs.existsSync(batchLock), state: stateFor(batch, definition, stateFile) });
  }
  if (command === 'pool-status') {
    const observedAt = timestamp(options.now);
    return output({ state: poolSnapshot(readPoolState(poolStateFile, observedAt)), observedAt });
  }
  if (command === 'pool-acquire') {
    if (!batch) throw new Error('--batch is required');
    verifyBatchOwner();
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    if (!definition.people.some((person) => person.slug === slug)) return fail('unknown-person', { batch, slug });
    const acquiredAt = timestamp(options.now);
    return withPoolMutation(() => {
      // The initial owner check is only an early diagnostic. Recheck after the
      // mutex so a released/reclaimed batch cannot receive a late lease.
      verifyBatchOwner();
      const state = readPoolState(poolStateFile, acquiredAt);
      const activeLeases = Object.values(state.leases);
      if (activeLeases.some((lease) => lease.batch === batch && lease.slug === slug)) return fail('pool-duplicate', { batch, slug });
      if (state.circuit.state === 'open') {
        if (Date.parse(acquiredAt) < Date.parse(state.circuit.blockedUntil)) return fail('pool-rate-limited', { blockedUntil: state.circuit.blockedUntil, circuit: poolCircuitSnapshot(state.circuit) });
        if (activeLeases.length) return fail('pool-draining', { blockedUntil: state.circuit.blockedUntil, activeLeases: activeLeases.length });
      }
      if (state.circuit.state === 'half-open') return fail('pool-half-open', { circuit: poolCircuitSnapshot(state.circuit) });
      if (state.circuit.state === 'closed' && activeLeases.length >= state.capacity) return fail('pool-capacity', { capacity: state.capacity, activeLeases: activeLeases.length });
      const probe = state.circuit.state === 'open';
      const leaseToken = crypto.randomUUID();
      state.leases[leaseToken] = { token: leaseToken, batch, slug, acquiredAt, status: 'reserved', probe };
      if (probe) {
        state.circuit = { ...state.circuit, state: 'half-open', probeLeaseToken: leaseToken };
      }
      state.updatedAt = acquiredAt;
      atomicJson(poolStateFile, state);
      return output({ batch, slug, leaseToken, probe, state: poolSnapshot(state) });
    });
  }
  if (command === 'pool-start') {
    if (!batch) throw new Error('--batch is required');
    verifyBatchOwner();
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    const leaseToken = requireValue(options, 'lease');
    const startedAt = timestamp(options.now);
    return withPoolMutation(() => {
      // See pool-acquire: owner validity must hold at the mutation point.
      verifyBatchOwner();
      const state = readPoolState(poolStateFile, startedAt);
      const lease = state.leases[leaseToken];
      if (!lease || lease.batch !== batch || lease.slug !== slug) return fail('lease-mismatch', { batch, slug });
      if (lease.status !== 'reserved') return fail('lease-not-reserved', { batch, slug, status: lease.status });
      if (state.circuit.state === 'open') {
        if (Date.parse(startedAt) < Date.parse(state.circuit.blockedUntil)) return fail('pool-rate-limited', { blockedUntil: state.circuit.blockedUntil, circuit: poolCircuitSnapshot(state.circuit) });
        return fail('pool-draining', { blockedUntil: state.circuit.blockedUntil });
      }
      if (state.circuit.state === 'half-open' && state.circuit.probeLeaseToken !== leaseToken) return fail('pool-half-open', { circuit: poolCircuitSnapshot(state.circuit) });
      lease.status = 'running';
      lease.startedAt = startedAt;
      state.updatedAt = startedAt;
      atomicJson(poolStateFile, state);
      return output({ batch, slug, status: lease.status });
    });
  }
  if (command === 'pool-release') {
    if (!batch) throw new Error('--batch is required');
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    const leaseToken = requireValue(options, 'lease');
    const outcome = requireValue(options, 'outcome');
    if (!POOL_OUTCOMES.has(outcome)) return fail('invalid-pool-outcome', { outcome });
    let retryAfterSeconds = null;
    if (options['retry-after-seconds'] !== undefined) {
      if (!/^\d+$/.test(options['retry-after-seconds'])) throw new Error('invalid --retry-after-seconds');
      retryAfterSeconds = Number(options['retry-after-seconds']);
    }
    const releasedAt = timestamp(options.now);
    return withPoolMutation(() => {
      const state = readPoolState(poolStateFile, releasedAt);
      const lease = state.leases[leaseToken];
      if (!lease || lease.batch !== batch || lease.slug !== slug) return fail('lease-mismatch', { batch, slug });
      if (!['reserved', 'running'].includes(lease.status)) return fail('invalid-lease-status', { batch, slug, status: lease.status });
      if (lease.status === 'reserved' && outcome !== 'cancelled') return fail('invalid-reserved-outcome', { batch, slug, outcome });
      delete state.leases[leaseToken];
      if (outcome === 'rate-limited') {
        circuitOpen(state, releasedAt, { batch, slug, leaseToken }, retryAfterSeconds);
      } else if (lease.probe && outcome === 'cancelled') {
        // A cancelled probe never proved the provider recovered. Preserve the
        // previous cooldown/count, reopen, and allow a new single probe once
        // no leases remain (immediately if the original cooldown already ended).
        state.circuit = { ...state.circuit, state: 'open', probeLeaseToken: null };
      } else if (lease.probe) {
        circuitClosed(state);
      }
      state.updatedAt = releasedAt;
      atomicJson(poolStateFile, state);
      return output({ batch, slug, released: true, outcome });
    });
  }
  if (command === 'release') {
    if (!batch) throw new Error('--batch is required');
    const token = requireValue(options, 'owner');
    return withPoolMutation(() => {
      if (!fs.existsSync(batchLock)) return fail('batch-not-claimed', { batch });
      const owner = readOwner(batchLock);
      if (owner.token !== token) return fail('owner-mismatch', { batch });
      const pool = readPoolState(poolStateFile, now());
      const leases = Object.values(pool.leases).filter((lease) => lease.batch === batch);
      if (leases.length) return fail('pool-leases-present', { batch, leases: leases.map((lease) => ({ slug: lease.slug, status: lease.status })) });
      const peopleRoot = path.join(locksRoot, 'people', batch);
      if (fs.existsSync(peopleRoot) && fs.readdirSync(peopleRoot).length) return fail('person-locks-present', { batch });
      if (!releaseLock(batchLock, token)) return fail('owner-mismatch', { batch });
      return output({ batch, released: true });
    });
  }
  if (command === 'claim-integration') {
    const owner = { kind: 'integration', token: options.owner || crypto.randomUUID(), claimedAt: now() };
    const integrationClaim = claimOrReadOwner(integrationLock, owner);
    if (!integrationClaim.claimed) return fail('integration-occupied', { owner: ownerSnapshot(integrationClaim.owner) });
    return output({ ownerToken: owner.token });
  }
  if (command === 'release-integration') {
    const token = requireValue(options, 'owner');
    if (!fs.existsSync(integrationLock)) return fail('integration-not-claimed');
    if (!releaseLock(integrationLock, token)) return fail('integration-owner-mismatch');
    return output({ released: true });
  }
  if (command === 'state') {
    if (!batch) throw new Error('--batch is required');
    verifyBatchOwner();
    const status = requireValue(options, 'status');
    if (!STATES.has(status)) return fail('invalid-state', { status });
    const state = stateFor(batch, definition, stateFile);
    const slug = options.slug && safeSegment(options.slug, 'slug');
    if (!slug) {
      if (status !== 'failed') return fail('slug-required-for-person-state', { batch });
      verifyIntegrationOwner();
      state.status = 'failed';
      state.integrationError = options.error || 'integration failed';
      state.updatedAt = now();
      atomicJson(stateFile, state);
      return output({ batch, state });
    }
    if (!state.people[slug]) return fail('unknown-person', { batch, slug });
    if (status === 'integrated') verifyIntegrationOwner();
    transition(state, slug, status, options.error);
    if (state.status === 'integrated') delete state.integrationError;
    atomicJson(stateFile, state);
    return output({ batch, state });
  }
  if (command === 'claim-person') {
    if (!batch) throw new Error('--batch is required');
    const batchOwner = requireValue(options, 'batch-owner');
    options.owner = batchOwner;
    verifyBatchOwner();
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    if (!definition.people.some((person) => person.slug === slug)) return fail('unknown-person', { batch, slug });
    const personLock = path.join(locksRoot, 'people', batch, slug);
    const owner = { kind: 'person', batch, slug, token: crypto.randomUUID(), claimedAt: now() };
    const personClaim = claimOrReadOwner(personLock, owner);
    if (!personClaim.claimed) return fail('person-occupied', { batch, slug, owner: ownerSnapshot(personClaim.owner) });
    const state = stateFor(batch, definition, stateFile);
    if (!['pending', 'failed'].includes(state.people[slug].status)) {
      releaseLock(personLock, owner.token);
      return fail('person-not-runnable', { batch, slug, status: state.people[slug].status });
    }
    transition(state, slug, 'running');
    atomicJson(stateFile, state);
    return output({ batch, slug, ownerToken: owner.token });
  }
  if (command === 'release-person') {
    if (!batch) throw new Error('--batch is required');
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    const personLock = path.join(locksRoot, 'people', batch, slug);
    const token = requireValue(options, 'owner');
    if (!fs.existsSync(personLock)) return fail('person-not-claimed', { batch, slug });
    if (!releaseLock(personLock, token)) return fail('owner-mismatch', { batch, slug });
    const peopleRoot = path.dirname(personLock);
    if (fs.readdirSync(peopleRoot).length === 0) fs.rmdirSync(peopleRoot);
    return output({ batch, slug, released: true });
  }
  if (command === 'promote') {
    if (!batch) throw new Error('--batch is required');
    verifyBatchOwner();
    verifyIntegrationOwner();
    const slug = safeSegment(requireValue(options, 'slug'), 'slug');
    if (!definition.people.some((person) => person.slug === slug)) return fail('unknown-person', { batch, slug });
    const staged = path.join(batchRoot, batch, slug);
    const target = path.join(root, 'data/biographies', slug);
    const state = stateFor(batch, definition, stateFile);
    if (state.people[slug].status !== 'staged' && state.people[slug].status !== 'promoted' && state.people[slug].status !== 'integrated') return fail('person-not-staged', { batch, slug, status: state.people[slug].status });
    if (!fs.existsSync(staged)) return fail('staged-person-missing', { batch, slug });
    const missing = REQUIRED_FILES.filter((file) => !fs.existsSync(path.join(staged, file)) || !fs.statSync(path.join(staged, file)).isFile());
    if (missing.length) return fail('staged-person-incomplete', { batch, slug, missing });
    if (fs.existsSync(target)) {
      const person = definition.people.find((candidate) => candidate.slug === slug);
      if (['promoted', 'integrated'].includes(state.people[slug].status) && promotedTargetMatches(target, person)) return output({ batch, slug, promotedTo: path.relative(root, target), idempotent: true });
      return fail('promotion-target-exists', { slug });
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.tmp-${process.pid}-${crypto.randomUUID()}`;
    try {
      fs.cpSync(staged, temporary, { recursive: true, errorOnExist: true, force: false });
      fs.renameSync(temporary, target);
    } finally {
      if (fs.existsSync(temporary)) fs.rmSync(temporary, { recursive: true, force: true });
    }
    transition(state, slug, 'promoted');
    atomicJson(stateFile, state);
    return output({ batch, slug, promotedTo: path.relative(root, target) });
  }
  throw new Error(`unknown command: ${command}`);
}

try {
  main();
} catch (error) {
  if (error instanceof ControlledFailure) process.exitCode = 1;
  else {
    process.stdout.write(`${JSON.stringify({ ok: false, error: 'invalid-request', message: error.message })}\n`);
    process.exitCode = 1;
  }
}
