import assert from 'node:assert/strict';
import { compareComparableDates, inferTemporal, scoreFromDimensions, stableTopologicalSort } from './temporal-utils.mjs';

assert.deepEqual(inferTemporal('公元前206年—公元前202年', -202), {
  start: { year: -206, month: null, day: null, leapMonth: null },
  end: { year: -202, month: null, day: null, leapMonth: null },
  calendar: 'unknown', precision: 'year', certainty: 'confirmed'
});
assert.deepEqual(inferTemporal('建安二十五年正月（220年）', 220), {
  start: { year: 220, month: 1, day: null, leapMonth: false },
  end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed'
});
assert.equal(inferTemporal('战后', null, { allowRelative: true }).precision, 'relative');
assert.equal(inferTemporal('1069年后数十年', null, { allowRelative: true }).start.year, null);
assert.equal(compareComparableDates(
  { temporal: inferTemporal('1125年', 1125) },
  { temporal: inferTemporal('1127年', 1127) }
), -2);
assert.equal(compareComparableDates(
  { temporal: inferTemporal('战后', null, { allowRelative: true }) },
  { temporal: inferTemporal('1127年', 1127) }
), null);

const ordered = stableTopologicalSort([
  { id: 'wei', temporal: inferTemporal('220年', 220), afterEventIds: ['cao-cao'] },
  { id: 'cao-cao', temporal: inferTemporal('建安二十五年正月（220年）', 220), afterEventIds: [] }
]);
assert.deepEqual(ordered.map((event) => event.id), ['cao-cao', 'wei']);

const score = scoreFromDimensions({
  politicalChange: 100, economicImpact: 0, militaryScale: 0, socialStructure: 0,
  ideologicalCultural: 0, internationalRelations: 0, territorialSovereignty: 0,
  institutionalLegacy: 40, historicalTurningPoint: 100
});
assert.equal(score.score, 278);

console.log('temporal utils: PASS');
