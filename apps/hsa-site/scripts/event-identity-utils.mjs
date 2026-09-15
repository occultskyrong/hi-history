import { createHash } from 'node:crypto';

// A relation is a human judgment against a specific recall policy, not a
// timeless suppression switch.  Raising this version deliberately exposes
// old decisions until they have been re-adjudicated.
export const CURRENT_IDENTITY_POLICY_VERSION = 'five-factor-containment-v2';
export const CURRENT_IDENTITY_REVIEW_EPOCH = '2026-09-08-round7';

export const normalizeIdentityText = (text) => String(text ?? '')
  .normalize('NFKC')
  .replace(/[\p{P}\p{S}\s]/gu, '')
  .replace(/(?:之战|战争|事件)$/u, '');

export function identityGrams(text, size = 2) {
  const value = normalizeIdentityText(text);
  const result = new Set();
  if (value.length <= size) {
    if (value) result.add(value);
    return result;
  }
  for (let index = 0; index <= value.length - size; index += 1) result.add(value.slice(index, index + size));
  return result;
}

export function jaccard(left, right) {
  const a = left instanceof Set ? left : new Set(left || []);
  const b = right instanceof Set ? right : new Set(right || []);
  if (!a.size && !b.size) return 0;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

export function fuzzyJaccard(left, right) {
  const a = [...new Set(left || [])].map((value) => normalizeIdentityText(value)).filter(Boolean);
  const b = [...new Set(right || [])].map((value) => normalizeIdentityText(value)).filter(Boolean);
  if (!a.length && !b.length) return 0;
  const used = new Set();
  let intersection = 0;
  for (const leftValue of a) {
    const matchIndex = b.findIndex((rightValue, index) => !used.has(index)
      && (leftValue === rightValue
        || (Math.min(leftValue.length, rightValue.length) >= 2
          && (leftValue.includes(rightValue) || rightValue.includes(leftValue)))));
    if (matchIndex >= 0) {
      used.add(matchIndex);
      intersection += 1;
    }
  }
  return intersection / (a.length + b.length - intersection);
}

export function identityTextSimilarity(left, right) {
  return jaccard(identityGrams(left), identityGrams(right));
}

export function sourceKeys(detail) {
  return new Set((detail?.evidence || []).map((source) => {
    const title = String(source.title || '').trim();
    return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
  }).filter(Boolean));
}

const stableValues = (values) => [...new Set((values || [])
  .map((value) => normalizeIdentityText(value))
  .filter(Boolean))].sort();

export function identityFingerprint(event) {
  const time = interval(event);
  const identity = {
    time,
    title: normalizeIdentityText(event.title),
    summary: normalizeIdentityText(event.summary),
    people: stableValues(event.people),
    places: stableValues(event.places),
    sources: [...sourceKeys(event.detail)].map(normalizeIdentityText).sort(),
    narrative: normalizeIdentityText(detailText(event))
  };
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

export function distinctDecisionMatches(decision, left, right) {
  return decision.policyVersion === CURRENT_IDENTITY_POLICY_VERSION
    && decision.reviewEpoch === CURRENT_IDENTITY_REVIEW_EPOCH
    && typeof decision.reason === 'string'
    && decision.reason.trim().length >= 30
    && reviewEvidenceMatches(decision.reviewEvidence, left, right)
    && decision.leftId === left.eventSlug
    && decision.rightId === right.eventSlug
    && typeof decision.leftFingerprint === 'string'
    && typeof decision.rightFingerprint === 'string'
    && decision.leftFingerprint === identityFingerprint(left)
    && decision.rightFingerprint === identityFingerprint(right);
}

const eventSteps = (event) => event.process?.subevents || event.detail?.chronology || [];
const eventSourceTitles = (event) => new Set((event.detail?.evidence || []).map((source) => String(source.title || '').trim()).filter(Boolean));
const timeKey = (event) => {
  const value = interval(event);
  return `${value.start}:${value.end}`;
};

export function reviewEvidenceMatches(evidence, left, right) {
  if (!evidence || typeof evidence !== 'object') return false;
  const sides = ['left', 'right'];
  const events = { left, right };
  for (const side of sides) {
    const event = events[side];
    const steps = eventSteps(event);
    const titles = new Set(steps.map((step) => String(step.title || '').trim()).filter(Boolean));
    const people = new Set(event.people || []);
    const places = new Set(event.places || []);
    const refs = eventSourceTitles(event);
    if (evidence.time?.[side] !== timeKey(event)
      || !Array.isArray(evidence.actors?.[side]) || !evidence.actors[side].length
      || !evidence.actors[side].every((value) => people.has(value))
      || typeof evidence.coreAction?.[side] !== 'string' || !titles.has(evidence.coreAction[side])
      || !Array.isArray(evidence.objectOrPlace?.[side]) || !evidence.objectOrPlace[side].length
      || !evidence.objectOrPlace[side].every((value) => places.has(value))
      || typeof evidence.directResult?.[side] !== 'string' || !titles.has(evidence.directResult[side])
      || !Array.isArray(evidence.sourceRefs?.[side]) || !evidence.sourceRefs[side].length
      || !evidence.sourceRefs[side].every((value) => refs.has(value))) return false;
  }
  return true;
}

// The review registry binds the reviewed relation set itself, not merely its
// length.  A replacement relation with the same count must open a backlog
// until the current epoch is explicitly regenerated after human review.
export function distinctRelationsDigest(relations) {
  const stable = [...(relations || [])]
    .map((relation) => ({
      leftId: relation.leftId,
      rightId: relation.rightId,
      relation: relation.relation,
      reason: relation.reason,
      policyVersion: relation.policyVersion,
      reviewEpoch: relation.reviewEpoch,
      leftFingerprint: relation.leftFingerprint,
      rightFingerprint: relation.rightFingerprint,
      reviewEvidence: relation.reviewEvidence
    }))
    .sort((left, right) => `${left.leftId}::${left.rightId}`.localeCompare(`${right.leftId}::${right.rightId}`, 'en'));
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}

export function interval(event) {
  return {
    start: event.temporal?.start?.year ?? event.year,
    end: event.temporal?.end?.year ?? event.temporal?.start?.year ?? event.year
  };
}

export function temporalSimilarity(left, right) {
  const a = interval(left);
  const b = interval(right);
  if (a.start === b.start && a.end === b.end) return 1;
  if (a.start <= b.end && b.start <= a.end) return 0.75;
  const gap = Math.max(a.start, b.start) - Math.min(a.end, b.end);
  return gap === 1 ? 0.4 : 0;
}

export function detailText(event) {
  if (event.process) return (event.process.subevents || []).map((item) => `${item.title || ''}${item.narrative || ''}`).join('');
  return (event.detail?.chronology || []).map((item) => `${item.title || ''}${item.text || ''}`).join('');
}

function textContainment(leftText, rightText) {
  const left = identityGrams(leftText);
  const right = identityGrams(rightText);
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const gram of left) if (right.has(gram)) intersection += 1;
  return intersection / Math.min(left.size, right.size);
}

function processSubeventContainment(left, right) {
  const leftSubevents = left.process?.subevents || [];
  const rightSubevents = right.process?.subevents || [];
  if (!leftSubevents.length && !rightSubevents.length) return 0;
  const rightText = `${right.summary}${detailText(right)}`;
  const leftText = `${left.summary}${detailText(left)}`;
  const scores = [
    ...leftSubevents.map((item) => textContainment(`${item.title || ''}${item.narrative || ''}`, rightText)),
    ...rightSubevents.map((item) => textContainment(`${item.title || ''}${item.narrative || ''}`, leftText))
  ];
  return Math.max(0, ...scores);
}

export function compareEventIdentity(left, right) {
  const title = identityTextSimilarity(left.title, right.title);
  const temporal = temporalSimilarity(left, right);
  const people = fuzzyJaccard(left.people, right.people);
  const places = fuzzyJaccard(left.places, right.places);
  const facts = identityTextSimilarity(`${left.summary}${detailText(left)}`, `${right.summary}${detailText(right)}`);
  const leftFacts = identityGrams(`${left.summary}${detailText(left)}`);
  const rightFacts = identityGrams(`${right.summary}${detailText(right)}`);
  let factIntersection = 0;
  for (const gram of leftFacts) if (rightFacts.has(gram)) factIntersection += 1;
  // Jaccard hides a short card copied from a long narrative.  Containment
  // measures how much of the smaller narrative is present in the larger one.
  const containment = leftFacts.size && rightFacts.size ? factIntersection / Math.min(leftFacts.size, rightFacts.size) : 0;
  const subeventContainment = processSubeventContainment(left, right);
  const sources = jaccard(sourceKeys(left.detail), sourceKeys(right.detail));
  const leftRange = interval(left);
  const rightRange = interval(right);
  const yearGap = Math.max(leftRange.start, rightRange.start) - Math.min(leftRange.end, rightRange.end);
  const score = 0.20 * title + 0.20 * temporal + 0.15 * people + 0.10 * places + 0.25 * facts + 0.10 * sources;
  const exactTitle = normalizeIdentityText(left.title) === normalizeIdentityText(right.title);
  const supportedOverlap = temporal > 0 && (people > 0 || places > 0 || sources > 0);
  const sameYearEntityCollision = temporal === 1
    && people > 0
    && places > 0
    && (people >= 0.5 || facts >= 0.18 || title >= 0.18);
  const sameYearEvidenceCollision = temporal === 1
    && sources > 0
    && (people > 0 || places > 0)
    && (facts >= 0.10 || title >= 0.10);
  const sameYearNarrativeCollision = temporal === 1
    && title >= 0.30
    && facts >= 0.20;
  const probableMisdatedCollision = yearGap >= 2
    && yearGap <= 5
    && title >= 0.40
    && people > 0
    && (places > 0 || sources > 0)
    && (facts >= 0.05 || sources > 0);
  const longRangeMisdatedCollision = yearGap >= 6
    && yearGap <= 15
    && title >= 0.45
    && people > 0
    && places > 0
    && sources > 0
    && facts >= 0.10;
  const sameYearNamedCollision = temporal === 1
    && title >= 0.55
    && people > 0
    && facts >= 0.12;
  const adjacentYearSupportedCollision = temporal === 0.4
    && title >= 0.4
    && people > 0
    && places > 0
    && sources > 0
    && facts >= 0.05;
  const wideNarrowNarrativeCollision = temporal > 0
    && containment >= 0.72
    && (people > 0 || places > 0 || sources > 0)
    && (facts >= 0.18 || title >= 0.18);
  const processProjectionCollision = temporal > 0
    && subeventContainment >= 0.72
    && (people > 0 || places > 0 || sources > 0);
  const candidate = exactTitle
    || sameYearEntityCollision
    || sameYearEvidenceCollision
    || sameYearNarrativeCollision
    || probableMisdatedCollision
    || longRangeMisdatedCollision
    || sameYearNamedCollision
    || adjacentYearSupportedCollision
    || wideNarrowNarrativeCollision
    || processProjectionCollision
    || (supportedOverlap && (facts >= 0.52 || title >= 0.64 || score >= 0.68));
  const band = exactTitle && temporal > 0 && facts >= 0.62
    ? 'same-occurrence'
    : score >= 0.82 && temporal > 0 && facts >= 0.55
      ? 'same-occurrence'
      : score >= 0.68 || (temporal > 0 && title >= 0.64 && facts >= 0.42)
        ? 'boundary-review'
        : 'weak-candidate';
  return {
    candidate,
    band,
    score: Number(score.toFixed(4)),
    features: Object.fromEntries(Object.entries({ title, temporal, people, places, facts, containment, subeventContainment, sources })
      .map(([key, value]) => [key, Number(value.toFixed(4))]))
  };
}
