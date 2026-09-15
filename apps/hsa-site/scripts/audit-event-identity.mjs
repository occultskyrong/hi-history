import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compareEventIdentity, CURRENT_IDENTITY_REVIEW_EPOCH, distinctDecisionMatches, distinctRelationsDigest, interval, normalizeIdentityText } from './event-identity-utils.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const ALL = process.argv.includes('--all');

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
const decisions = await readJson(process.env.EVENT_IDENTITY_DECISIONS_FILE || path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json'));
const reviewRegistry = await readJson(process.env.EVENT_IDENTITY_REVIEW_REGISTRY_FILE || path.join(SITE_ROOT, 'scripts', 'event-identity-review-epochs.json'));
const events = [];
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.slug);
  const [summaries, details, processes] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json'))
  ]);
  for (const event of summaries) events.push({
    ...event,
    dynastyId: dynasty.id,
    detail: details[event.id],
    process: processes[event.id]
  });
}

const candidates = [];
const staleRelations = [];
for (let leftIndex = 0; leftIndex < events.length; leftIndex += 1) {
  for (let rightIndex = leftIndex + 1; rightIndex < events.length; rightIndex += 1) {
    const left = events[leftIndex];
    const right = events[rightIndex];
    const leftRange = interval(left);
    const rightRange = interval(right);
    const separated = Math.max(leftRange.start, rightRange.start) - Math.min(leftRange.end, rightRange.end);
    if (separated > 15 && normalizeIdentityText(left.title) !== normalizeIdentityText(right.title)) continue;
    const comparison = compareEventIdentity(left, right);
    if (!comparison.candidate) continue;
    const pairKey = [left.id, right.id].sort().join('::');
    const decision = (decisions.distinctRelations || []).find((item) =>
      (item.leftId === left.eventSlug && item.rightId === right.eventSlug)
      || (item.leftId === right.eventSlug && item.rightId === left.eventSlug));
    if (decision && distinctDecisionMatches(
      decision,
      decision.leftId === left.eventSlug ? left : right,
      decision.leftId === left.eventSlug ? right : left
    )) continue;
    candidates.push({
      pairKey,
      band: comparison.band,
      score: comparison.score,
      features: comparison.features,
      left: { dynastyId: left.dynastyId, id: left.id, year: left.year, title: left.title },
      right: { dynastyId: right.dynastyId, id: right.id, year: right.year, title: right.title }
    });
  }
}

for (const decision of decisions.distinctRelations || []) {
  const left = events.find((event) => event.eventSlug === decision.leftId);
  const right = events.find((event) => event.eventSlug === decision.rightId);
  if (!left || !right || !distinctDecisionMatches(decision, left, right)) {
    staleRelations.push({ leftId: decision.leftId, rightId: decision.rightId, relation: decision.relation });
  }
}
const currentEpoch = reviewRegistry.epochs?.find((epoch) => epoch.id === reviewRegistry.currentEpoch);
if (!currentEpoch
  || currentEpoch.id !== CURRENT_IDENTITY_REVIEW_EPOCH
  || currentEpoch.relationCount !== (decisions.distinctRelations || []).length
  || currentEpoch.reviewedAtVersion !== manifest.version
  || currentEpoch.relationDigest !== distinctRelationsDigest(decisions.distinctRelations)
  || !currentEpoch.trigger
  || !currentEpoch.scope) {
  staleRelations.push({ type: 'review-epoch-registry', epoch: CURRENT_IDENTITY_REVIEW_EPOCH });
}

candidates.sort((left, right) => right.score - left.score || left.pairKey.localeCompare(right.pairKey, 'en'));
const counts = candidates.reduce((result, candidate) => {
  result[candidate.band] = (result[candidate.band] || 0) + 1;
  return result;
}, {});
console.log(JSON.stringify({
  eventCount: events.length,
  candidateCount: candidates.length,
  staleRelationCount: staleRelations.length,
  staleRelations: ALL ? staleRelations : staleRelations.slice(0, 100),
  counts,
  candidates: ALL ? candidates : candidates.slice(0, 100)
}, null, 2));
if (candidates.length || staleRelations.length) process.exitCode = 1;
