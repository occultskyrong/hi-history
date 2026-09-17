#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(path.join(root, relative), 'utf8');
const extractFunction = (source, name) => {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `missing ${name}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated ${name}`);
};
const factory = (relative, name) => vm.runInNewContext(`
  const strip = (claim) => { const { assessment, ...rest } = claim; return rest; };
  const byId = (items) => [...items].sort((left, right) => String(left.id).localeCompare(String(right.id), 'en'));
  ${extractFunction(read(relative), name)}
  ${name};
`);
const scriptPayload = factory('scripts/verify-biography-fingerprints.mjs', 'buildPayload');
const pagePayload = factory('index.html', 'fingerprintPayload');

const citation = (id, sourceId, upstream = []) => ({ id, sourceId, derivedFromCitationIds: upstream });
const source = (id) => ({ id, title: `source-${id}` });
const chain = Array.from({ length: 10 }, (_, index) => citation(index + 1, index + 1, index === 9 ? [] : [index + 2]));
const alternativeCitation = citation(100, 100, [101]);
const alternativeUpstream = citation(101, 101);
const claim = { id: 1, evidence: [{ citationId: 1 }], alternativeClaimIds: [2], assessment: { review: {} } };
const alternative = { id: 2, evidence: [{ citationId: 100 }], alternativeClaimIds: [], assessment: { review: {} } };
const claimById = new Map([[1, claim], [2, alternative]]);
const citationById = new Map([...chain, alternativeCitation, alternativeUpstream].map((item) => [item.id, item]));
const sourceById = new Map([...chain, alternativeCitation, alternativeUpstream].map((item) => [item.sourceId, source(item.sourceId)]));
const pack = { claims: claimById, citations: citationById, sources: sourceById };
const expectedCitationIds = [1, 10, 100, 101, 2, 3, 4, 5, 6, 7, 8, 9];
const invoke = (name, targetClaim, citations = citationById, sources = sourceById) => {
  if (name === 'script') return scriptPayload(targetClaim, claimById, citations, sources, 'biography-evidence-v1');
  return pagePayload(targetClaim, { ...pack, citations, sources }, 'biography-evidence-v1');
};
for (const name of ['script', 'page']) {
  const result = invoke(name, claim);
  assert.deepEqual([...result.citations.map((item) => item.id)], expectedCitationIds, `${name}: deep and alternative citations`);
  assert.deepEqual([...result.sources.map((item) => item.id)], expectedCitationIds, `${name}: deep and alternative sources`);
  assert.deepEqual([...result.alternatives.map((item) => item.id)], [2], `${name}: direct alternative included`);
  assert.throws(() => invoke(name, { ...claim, alternativeClaimIds: [999] }), /alternativeClaimIds 不可解析 999/, `${name}: missing alternative claim fails`);
  assert.throws(() => invoke(name, { ...claim, evidence: [{ citationId: 999 }] }), /citation 不可解析 999/, `${name}: missing citation fails`);
  const missingSources = new Map(sourceById); missingSources.delete(100);
  assert.throws(() => invoke(name, claim, citationById, missingSources), /source 不可解析 100/, `${name}: missing source fails`);
}
const verifier = read('scripts/verify-biography-fingerprints.mjs');
const page = read('index.html');
assert.match(verifier, /review\.reviewedAt = new Date\(\)\.toISOString\(\);/, 'write timestamp remains UTC ISO');
assert.doesNotMatch(verifier, /depth\s*>\s*8/, 'script must not truncate dependency depth');
assert.doesNotMatch(page, /depth>8/, 'page must not truncate dependency depth');
assert.match(page, /旧评定不作为当前可信标签/, 'stale page state must suppress old strength');
assert.match(page, /states\.get\(item\.id\).*state==='valid'/, 'alternative display must also gate stale strength');
console.log('biography fingerprint regression: PASS (17 assertions)');
