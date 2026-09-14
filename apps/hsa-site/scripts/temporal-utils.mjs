const APPROXIMATE_MARKERS = /约|前后|左右|推定|相传|大致|初年|末年/;
const CONTESTED_MARKERS = /争议|一说|或作/;
const RANGE_CONNECTOR = /^\s*(?:年)?\s*(?:—|–|-|至|到)\s*(?:公元)?\s*$/;
const CHINESE_MONTHS = new Map([
  ['正', 1], ['元', 1], ['一', 1], ['二', 2], ['三', 3], ['四', 4], ['五', 5], ['六', 6],
  ['七', 7], ['八', 8], ['九', 9], ['十', 10], ['十一', 11], ['冬', 11], ['十二', 12], ['腊', 12]
]);

export const ORDERED_CALENDARS = new Map([
  ['chinese-lunisolar', 0],
  ['gregorian', 1],
  ['unknown', 2]
]);

function absoluteYears(text) {
  const matches = [];
  const expression = /(?:公元)?(前)?(\d{3,4})\s*年?/g;
  for (const match of String(text || '').matchAll(expression)) {
    const value = Number(match[2]) * (match[1] ? -1 : 1);
    if (value !== 0) matches.push({ value, index: match.index, end: match.index + match[0].length });
  }
  return matches;
}

function explicitRange(text) {
  const years = absoluteYears(text);
  for (let index = 0; index < years.length - 1; index += 1) {
    const left = years[index];
    const right = years[index + 1];
    const between = String(text).slice(left.end, right.index);
    if (RANGE_CONNECTOR.test(between)) return [left.value, right.value];
  }
  return null;
}

function explicitMonth(text, year) {
  const source = String(text || '');
  const arabic = source.match(/(?:公元)?前?\d{3,4}年\s*(\d{1,2})月/);
  if (arabic) {
    const month = Number(arabic[1]);
    if (month >= 1 && month <= 12) {
      return { month, leapMonth: false, calendar: year >= 1912 ? 'gregorian' : 'chinese-lunisolar' };
    }
  }
  const traditional = source.match(/(闰)?(正|元|十一|十二|一|二|三|四|五|六|七|八|九|十|冬|腊)月/);
  if (!traditional) return null;
  return {
    month: CHINESE_MONTHS.get(traditional[2]),
    leapMonth: Boolean(traditional[1]),
    calendar: 'chinese-lunisolar'
  };
}

function historicalDate(year, monthInfo = null) {
  return {
    year,
    month: monthInfo?.month ?? null,
    day: null,
    leapMonth: monthInfo?.leapMonth ?? null
  };
}

export function inferTemporal(text, fallbackYear = null, { allowRelative = false } = {}) {
  const source = String(text || '').trim();
  if (allowRelative && /(?:年代|以后|之后|后数|数十年|数年|时期|战后|前期|中期|后期)/.test(source)) {
    return {
      start: historicalDate(null),
      end: null,
      calendar: 'unknown',
      precision: 'relative',
      certainty: APPROXIMATE_MARKERS.test(source) ? 'probable' : 'confirmed'
    };
  }
  const range = explicitRange(source);
  const years = absoluteYears(source);
  const startYear = range?.[0] ?? years[0]?.value ?? fallbackYear;
  const certainty = CONTESTED_MARKERS.test(source)
    ? 'contested'
    : APPROXIMATE_MARKERS.test(source) ? 'probable' : 'confirmed';

  if (!Number.isInteger(startYear) || startYear === 0) {
    if (!allowRelative) throw new Error(`缺少可用的绝对年：${source || '(空)'}`);
    return {
      start: historicalDate(null),
      end: null,
      calendar: 'unknown',
      precision: 'relative',
      certainty
    };
  }

  const monthInfo = range ? null : explicitMonth(source, startYear);
  const endYear = range?.[1] ?? null;
  return {
    start: historicalDate(startYear, monthInfo),
    end: Number.isInteger(endYear) ? historicalDate(endYear) : null,
    calendar: monthInfo?.calendar ?? 'unknown',
    precision: monthInfo ? 'month' : 'year',
    certainty
  };
}

export function compareReadyEvents(left, right) {
  const leftTime = left.temporal;
  const rightTime = right.temporal;
  const leftCalendar = ORDERED_CALENDARS.get(leftTime?.calendar) ?? 2;
  const rightCalendar = ORDERED_CALENDARS.get(rightTime?.calendar) ?? 2;
  if (leftCalendar !== rightCalendar) return leftCalendar - rightCalendar;

  if (leftTime?.calendar !== 'unknown' && rightTime?.calendar === leftTime.calendar) {
    const leftMonth = leftTime.start?.month;
    const rightMonth = rightTime.start?.month;
    const leftKnown = Number.isInteger(leftMonth);
    const rightKnown = Number.isInteger(rightMonth);
    if (leftKnown !== rightKnown) return leftKnown ? -1 : 1;
    if (leftKnown && leftMonth !== rightMonth) return leftMonth - rightMonth;
    if (leftKnown) {
      const leftDay = leftTime.start?.day;
      const rightDay = rightTime.start?.day;
      const leftDayKnown = Number.isInteger(leftDay);
      const rightDayKnown = Number.isInteger(rightDay);
      if (leftDayKnown !== rightDayKnown) return leftDayKnown ? -1 : 1;
      if (leftDayKnown && leftDay !== rightDay) return leftDay - rightDay;
    }
  }
  // ADR-0002：稳定排序键可能是整型主键，统一按字符串比较；同号段内字典序与数值序一致
  return String(left.id).localeCompare(String(right.id), 'en');
}

export function compareComparableDates(left, right) {
  const leftTime = left.temporal;
  const rightTime = right.temporal;
  const leftYear = leftTime?.start?.year;
  const rightYear = rightTime?.start?.year;
  if (!Number.isInteger(leftYear) || !Number.isInteger(rightYear)) return null;
  if (leftYear !== rightYear) return leftYear - rightYear;
  if (leftTime.calendar === 'unknown' || leftTime.calendar !== rightTime.calendar) return null;
  const leftMonth = leftTime.start.month;
  const rightMonth = rightTime.start.month;
  if (!Number.isInteger(leftMonth) || !Number.isInteger(rightMonth)) return null;
  if (leftMonth !== rightMonth) return leftMonth - rightMonth;
  const leftDay = leftTime.start.day;
  const rightDay = rightTime.start.day;
  if (!Number.isInteger(leftDay) || !Number.isInteger(rightDay)) return null;
  return leftDay - rightDay;
}

export function stableTopologicalSort(events) {
  const byId = new Map(events.map((event) => [event.id, event]));
  const outgoing = new Map(events.map((event) => [event.id, []]));
  const indegree = new Map(events.map((event) => [event.id, 0]));

  for (const event of events) {
    for (const predecessorId of event.afterEventIds || []) {
      if (!byId.has(predecessorId)) continue;
      outgoing.get(predecessorId).push(event.id);
      indegree.set(event.id, indegree.get(event.id) + 1);
    }
  }

  const ready = events.filter((event) => indegree.get(event.id) === 0).sort(compareReadyEvents);
  const result = [];
  while (ready.length) {
    const current = ready.shift();
    result.push(current);
    for (const nextId of outgoing.get(current.id)) {
      indegree.set(nextId, indegree.get(nextId) - 1);
      if (indegree.get(nextId) === 0) {
        ready.push(byId.get(nextId));
        ready.sort(compareReadyEvents);
      }
    }
  }
  if (result.length !== events.length) throw new Error('时序关系存在环');
  return result;
}

export function scoreFromDimensions(dimensions) {
  const caps = {
    politicalChange: 200,
    economicImpact: 150,
    militaryScale: 120,
    socialStructure: 120,
    ideologicalCultural: 100,
    internationalRelations: 100,
    territorialSovereignty: 80,
    institutionalLegacy: 80,
    historicalTurningPoint: 50
  };
  const numerator = Object.entries(caps).reduce((sum, [key, cap]) => {
    const dimension = dimensions[key];
    return sum + cap * dimension * dimension * (300 - 2 * dimension);
  }, 0);
  return { rawScore: numerator / 1_000_000, score: Math.floor((numerator + 500_000) / 1_000_000) };
}
