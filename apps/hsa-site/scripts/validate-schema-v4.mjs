import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compareComparableDates, scoreFromDimensions, stableTopologicalSort } from './temporal-utils.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRootArgument = process.argv.indexOf('--data-root');
const DATA_ROOT = dataRootArgument >= 0
  ? path.resolve(process.argv[dataRootArgument + 1] || '')
  : path.join(SITE_ROOT, 'data', 'dynasties');
const DIMENSIONS = ['politicalChange', 'economicImpact', 'militaryScale', 'socialStructure', 'ideologicalCultural', 'internationalRelations', 'territorialSovereignty', 'institutionalLegacy', 'historicalTurningPoint'];
const PRIMARY_RELATIONS = ['direct-causation', 'structural-incubation', 'path-dependency', 'convergent-causation', 'missed-opportunity'];
const SCORE_EVIDENCE_LEVELS = ['adequate', 'strong'];
const EVENT_FIELDS = new Set(['id', 'eventSlug', 'dynastyId', 'periodId', 'year', 'date', 'temporal', 'afterEventIds', 'title', 'summary', 'people', 'peopleIds', 'places', 'topics', 'sourceCount', 'major', 'kind', 'processCount', 'regimeIds', 'impactScore']);
const DETAIL_FIELDS = new Set(['id', 'eventSlug', 'eventId', 'chronology', 'evidence', 'disputes', 'originalQuote']);
const CHRONOLOGY_FIELDS = new Set(['marker', 'title', 'text']);
const PROCESS_FIELDS = new Set(['id', 'eventSlug', 'eventId', 'title', 'span', 'overview', 'granularity', 'subevents']);
const SUBEVENT_FIELDS = new Set(['id', 'subEventSlug', 'parentEventId', 'sequence', 'phase', 'date', 'temporal', 'afterEventIds', 'title', 'narrative', 'places', 'actorActions', 'certainty', 'evidence', 'disputes', 'summary', 'consequence', 'transition']);
const ACTION_FIELDS = new Set(['personId', 'personSlug', 'personName', 'role', 'action', 'result', 'target']);
const PERSON_PROCESS_ACTION_FIELDS = new Set(['processId', 'processTitle', 'subEventId', 'date', 'title', 'role', 'action', 'result']);
const EVIDENCE_FIELDS = new Set(['title', 'url']);
const TEMPORAL_FIELDS = new Set(['start', 'end', 'calendar', 'precision', 'certainty']);
const HISTORICAL_DATE_FIELDS = new Set(['year', 'month', 'day', 'leapMonth']);
const SCORE_FIELDS = new Set(['algorithm', 'status', 'dimensions', 'rawScore', 'score', 'primaryRelation', 'evidence']);
const errors = [];
const warnings = [];
const projectStory = (event) => {
  const projection = {
    id: event.id, year: event.year, date: event.date, temporal: event.temporal,
    afterEventIds: event.afterEventIds, title: event.title, summary: event.summary,
    people: event.people, places: event.places, topics: event.topics,
    sourceCount: event.sourceCount, major: event.major, kind: event.kind
  };
  if (event.kind === 'process') projection.processCount = event.processCount;
  if (event.regimeIds) projection.regimeIds = event.regimeIds;
  return projection;
};
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
const validateStringArray = (value, label) => {
  if (!Array.isArray(value) || value.some((item) => !isNonEmptyString(item))) fail(`${label}: 必须是字符串数组，元素不得为空`);
};
const validateUniqueStringArray = (value, label) => {
  validateStringArray(value, label);
  if (Array.isArray(value) && new Set(value).size !== value.length) fail(`${label}: 不得包含重复值`);
};
const validateAllowedFields = (value, allowed, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail(`${label}: 未声明字段 ${key}`);
};
const gregorianMonthLength = (historicalYear, month) => {
  const astronomicalYear = historicalYear < 0 ? historicalYear + 1 : historicalYear;
  if (month === 2) {
    const leap = astronomicalYear % 4 === 0 && (astronomicalYear % 100 !== 0 || astronomicalYear % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
};

function validateEvidence(evidence, label) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    fail(`${label}: evidence 必须是非空数组`);
    return;
  }
  const urls = new Set();
  for (const [index, source] of evidence.entries()) {
    const sourceLabel = `${label}.evidence[${index}]`;
    validateAllowedFields(source, EVIDENCE_FIELDS, sourceLabel);
    if (!source || typeof source !== 'object' || !isNonEmptyString(source.title)) fail(`${sourceLabel}: title 必须是非空字符串`);
    if (!isNonEmptyString(source?.url) || !/^https?:\/\/\S+$/iu.test(source.url)) fail(`${sourceLabel}: url 必须是稳定的 http(s) 链接`);
    else if (urls.has(source.url)) warn(`${sourceLabel}: evidence URL 在同一证据列表重复`);
    else urls.add(source.url);
  }
}

function validateDate(date, precision, calendar, label, topLevel = false) {
  if (!date || typeof date !== 'object') return fail(`${label}: temporal date 缺失`);
  validateAllowedFields(date, HISTORICAL_DATE_FIELDS, label);
  if (topLevel && (!Number.isInteger(date.year) || date.year === 0)) fail(`${label}: 顶层 start.year 必须是非零整数`);
  if (date.year !== null && (!Number.isInteger(date.year) || date.year === 0)) fail(`${label}: year 必须是非零整数或 null`);
  if (date.month !== null && (!Number.isInteger(date.month) || date.month < 1 || date.month > 12)) fail(`${label}: month 超出范围`);
  const maxDay = calendar === 'gregorian' && Number.isInteger(date.year) && Number.isInteger(date.month)
    ? gregorianMonthLength(date.year, date.month)
    : calendar === 'chinese-lunisolar' ? 30 : 31;
  if (date.day !== null && (!Number.isInteger(date.day) || date.day < 1 || date.day > maxDay)) fail(`${label}: day 超出范围`);
  if (date.month === null && date.leapMonth !== null) fail(`${label}: 月份未知时 leapMonth 必须为 null`);
  if (date.month !== null && typeof date.leapMonth !== 'boolean') fail(`${label}: 月份已知时 leapMonth 必须为 boolean`);
  if (calendar === 'gregorian' && date.month !== null && date.leapMonth !== false) fail(`${label}: 公历月份 leapMonth 必须为 false`);
  if (calendar === 'unknown' && date.month !== null) fail(`${label}: 历法未知时不得写入月日`);
  if (precision === 'year' && (date.year === null || date.month !== null || date.day !== null)) fail(`${label}: year 精度与数值不匹配`);
  if (precision === 'month' && (date.year === null || date.month === null || date.day !== null)) fail(`${label}: month 精度与数值不匹配`);
  if (precision === 'day' && (date.year === null || date.month === null || date.day === null)) fail(`${label}: day 精度与数值不匹配`);
  if (precision === 'relative' && (date.year !== null || date.month !== null || date.day !== null)) fail(`${label}: relative 精度必须保持年月日为 null`);
}

function validateTemporal(record, label, topLevel = false, certaintyText = '', disputes = []) {
  const temporal = record.temporal;
  if (!temporal || typeof temporal !== 'object') return fail(`${label}: temporal 缺失`);
  validateAllowedFields(temporal, TEMPORAL_FIELDS, `${label}.temporal`);
  if (!['chinese-lunisolar', 'gregorian', 'unknown'].includes(temporal.calendar)) fail(`${label}: calendar 非法`);
  if (!['year', 'month', 'day', 'relative'].includes(temporal.precision)) fail(`${label}: precision 非法`);
  if (!['confirmed', 'probable', 'contested'].includes(temporal.certainty)) fail(`${label}: certainty 非法`);
  validateDate(temporal.start, temporal.precision, temporal.calendar, `${label}.start`, topLevel);
  if (temporal.end !== null) {
    validateDate(temporal.end, 'year', temporal.calendar, `${label}.end`);
    if (temporal.precision !== 'year') fail(`${label}: 当前契约下有 end 时 precision 必须为 year`);
    if (temporal.start?.year > temporal.end?.year) fail(`${label}: temporal.end 早于 start`);
  }
  if (topLevel && record.year !== temporal.start?.year) fail(`${label}: year 不等于 temporal.start.year`);
  const hasApproximation = /约|前后|左右|推定|相传|大致|初年|末年/.test(certaintyText);
  if (temporal.certainty === 'probable' && !hasApproximation && !disputes.length) fail(`${label}: probable 缺少显式限定词或 disputes`);
  if (temporal.certainty === 'contested' && !disputes.length) fail(`${label}: contested 必须有 disputes`);
}

function validateGraph(records, validIds, label) {
  // ADR-0002：afterEventIds 已改为整型主键，图索引一律以整型主键为键。
  const graphKey = (record) => record.id;
  const byIdForGraph = new Map(records.map((record) => [graphKey(record), record]));
  for (const record of records) {
    const selfKey = graphKey(record);
    if (!Array.isArray(record.afterEventIds)) {
      fail(`${label}/${record.id}: afterEventIds 必须是数组`);
      continue;
    }
    if (new Set(record.afterEventIds || []).size !== (record.afterEventIds || []).length) fail(`${label}/${record.id}: afterEventIds 不得重复`);
    for (const predecessorId of record.afterEventIds || []) {
      if (!validIds.has(predecessorId)) fail(`${label}/${record.id}: 前置引用不存在 ${predecessorId}`);
      if (predecessorId === selfKey) fail(`${label}/${record.id}: 不得自引`);
      const predecessor = byIdForGraph.get(predecessorId);
      const predecessorYear = predecessor?.year ?? predecessor?.temporal?.start?.year;
      const currentYear = record.year ?? record.temporal?.start?.year;
      if (Number.isInteger(predecessorYear) && Number.isInteger(currentYear) && predecessorYear > currentYear) fail(`${label}/${record.id}: 前置事件年份晚于当前事件`);
      if (predecessor && compareComparableDates(predecessor, record) > 0) fail(`${label}/${record.id}: 精确日期与 afterEventIds 方向冲突`);
    }
  }
  const graphRecords = records.map((record) => ({ ...record, id: graphKey(record), afterEventIds: Array.isArray(record.afterEventIds) ? record.afterEventIds : [] }));
  try { stableTopologicalSort(graphRecords); } catch (error) { fail(`${label}: ${error.message}`); }
}

function validateScore(score, label) {
  if (!score || typeof score !== 'object') return fail(`${label}: impactScore 缺失`);
  validateAllowedFields(score, SCORE_FIELDS, `${label}.impactScore`);
  if (score.algorithm !== 'hpif-nine-dimension-smoothstep-v1') return fail(`${label}: 评分算法标识错误`);
  if ('primaryRelation' in score && !PRIMARY_RELATIONS.includes(score.primaryRelation)) fail(`${label}: primaryRelation 非法`);
  if (score.status === 'unrated') {
    if (['dimensions', 'rawScore', 'score', 'evidence'].some((key) => key in score)) fail(`${label}: unrated 不得携带评分数值或证据状态`);
    return;
  }
  if (score.status !== 'rated') return fail(`${label}: 评分状态错误`);
  if ('evidence' in score && !SCORE_EVIDENCE_LEVELS.includes(score.evidence)) fail(`${label}: 评分 evidence 非法`);
  if (!score.dimensions || typeof score.dimensions !== 'object' || Array.isArray(score.dimensions)
    || Object.keys(score.dimensions).sort().join('|') !== [...DIMENSIONS].sort().join('|')) {
    fail(`${label}: 九维字段不完整`);
    return;
  }
  for (const key of DIMENSIONS) {
    const value = score.dimensions?.[key];
    if (!Number.isInteger(value) || value < 0 || value > 100 || value % 10 !== 0) fail(`${label}: ${key} 必须是 0..100 的 10 倍数`);
  }
  const expected = scoreFromDimensions(score.dimensions);
  if (!Number.isFinite(score.rawScore) || !Number.isInteger(score.score) || Math.abs(score.rawScore - expected.rawScore) > 0.000001 || score.score !== expected.score) fail(`${label}: 九维总分未按标准公式计算`);
}

function sourceWorkCount(detail) {
  return new Set((detail?.evidence || []).map((source) => {
    const title = String(source.title || '').trim();
    return title.match(/《[^\u300b]+》/)?.[0] || title.split('·')[0].trim();
  }).filter(Boolean)).size;
}

const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
// ADR-0002：关联字段改为整型主键属不兼容变更，契约版本升至 5
if (manifest.schemaVersion !== 5) fail('manifest.schemaVersion 必须为 5');
if (!/^0\.\d+\.\d+$/.test(manifest.version)) fail('manifest.version 必须是 0.x.x');
const globalIds = new Set();
const globalSubeventIds = new Set();
const authoritativeEvents = new Map();
let eventCount = 0;
let detailCount = 0;
let processCount = 0;
let subEventCount = 0;
let dynastyPersonCount = 0;

for (const dynasty of manifest.dynasties) {
  const rangeLabel = `${dynasty.id}/range`;
  if (!dynasty.officialRange || !Number.isInteger(dynasty.officialRange.start) || !Number.isInteger(dynasty.officialRange.end) || dynasty.officialRange.start > dynasty.officialRange.end) {
    fail(`${rangeLabel}: officialRange 非法`);
  }
  if (!dynasty.coverageRange || dynasty.coverageRange.start !== dynasty.periods[0]?.start || dynasty.coverageRange.end !== dynasty.periods.at(-1)?.end) {
    fail(`${rangeLabel}: coverageRange 必须等于时期覆盖边界`);
  }
  for (let index = 0; index < dynasty.periods.length; index += 1) {
    const period = dynasty.periods[index];
    const periodLabel = `${dynasty.id}/period/${period.id}`;
    if (!Number.isInteger(period.start) || !Number.isInteger(period.end) || period.start > period.end) fail(`${periodLabel}: start/end 非法`);
    if (!['prelude', 'official', 'continuation'].includes(period.relation)) fail(`${periodLabel}: relation 非法`);
    if (period.relation === 'prelude' && period.end >= dynasty.officialRange.start) fail(`${periodLabel}: 建国前史不得进入正式区间`);
    if (period.relation === 'official' && (period.start < dynasty.officialRange.start || period.end > dynasty.officialRange.end)) fail(`${periodLabel}: 正式时期越出 officialRange`);
    if (period.relation === 'continuation' && period.start <= dynasty.officialRange.end) fail(`${periodLabel}: 延续时期不得进入正式区间`);
    if (index > 0 && dynasty.periods[index - 1].end + 1 !== period.start) fail(`${periodLabel}: 时期必须连续且不得重叠`);
  }
  const root = path.join(DATA_ROOT, dynasty.slug);
  const [events, details, processes, people] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json')),
    readJson(path.join(root, 'people.json'))
  ]);
  const dynastyIds = new Set(events.map((event) => event.id));
  for (const eventId of Object.keys(details)) if (!dynastyIds.has(Number(eventId))) fail(`${dynasty.id}/${eventId}: details.json 存在无对应事件的详情`);
  for (const eventId of Object.keys(processes)) if (!dynastyIds.has(Number(eventId))) fail(`${dynasty.id}/${eventId}: processes.json 存在无对应事件的过程`);
  for (const event of events) {
    const label = `${dynasty.id}/${event.id}`;
    validateAllowedFields(event, EVENT_FIELDS, label);
    if (!Number.isInteger(event.id) || !isNonEmptyString(event.date) || !isNonEmptyString(event.title) || !isNonEmptyString(event.summary)) fail(`${label}: id/date/title/summary 非法（id 必须是整型，date/title/summary 必须是非空字符串）`);
    if (globalIds.has(event.id)) fail(`${label}: 全站重复 ID`);
    globalIds.add(event.id);
    authoritativeEvents.set(event.id, event);
    const process = processes[event.id];
    validateTemporal(event, label, true, `${event.date || ''} ${process?.span || ''}`, details[event.id]?.disputes || []);
    validateScore(event.impactScore, label);
    validateUniqueStringArray(event.people, `${label}: people`);
    validateUniqueStringArray(event.places, `${label}: places`);
    validateUniqueStringArray(event.topics, `${label}: topics`);
    if (event.regimeIds !== undefined) {
      validateUniqueStringArray(event.regimeIds, `${label}: regimeIds`);
      if (Array.isArray(event.regimeIds) && event.regimeIds.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) fail(`${label}: regimeIds 必须使用小写 ASCII kebab-case`);
    }
    if (!Number.isInteger(event.sourceCount) || event.sourceCount < 1) fail(`${label}: sourceCount 必须是正整数`);
    if (typeof event.major !== 'boolean') fail(`${label}: major 必须是 boolean`);
    if (!['point', 'process'].includes(event.kind)) fail(`${label}: kind 非法`);
    if ((event.kind === 'process') !== Boolean(process)) fail(`${label}: kind 与 processes.json 不一致`);
    if (event.kind === 'point' && 'processCount' in event) fail(`${label}: point 事件不得携带 processCount`);
    if (process && (!Array.isArray(process.subevents) || event.processCount !== process.subevents.length)) fail(`${label}: processCount 不一致`);
    if (!details[event.id]) fail(`${label}: 缺少详情`);
    else {
      const detail = details[event.id];
      validateAllowedFields(detail, DETAIL_FIELDS, `${label}/detail`);
      if (detail.eventId !== event.id) fail(`${label}: detail.eventId 与事件 ID 不一致`);
      if (!Array.isArray(detail.chronology)) fail(`${label}: detail.chronology 必须是数组`);
      validateEvidence(detail.evidence, `${label}/detail`);
      validateStringArray(detail.disputes, `${label}/detail.disputes`);
      if (detail.originalQuote !== undefined && !isNonEmptyString(detail.originalQuote)) fail(`${label}/detail.originalQuote: 必须是非空字符串`);
      if (event.kind === 'point' && (!Array.isArray(detail.chronology) || detail.chronology.length < 2)) fail(`${label}: 普通事件必须有至少 2 个 chronology 步骤`);
      for (const [index, step] of (detail.chronology || []).entries()) {
        if (!step || typeof step !== 'object') fail(`${label}/chronology[${index}]: 步骤必须是对象`);
        else {
          validateAllowedFields(step, CHRONOLOGY_FIELDS, `${label}/chronology[${index}]`);
          for (const field of CHRONOLOGY_FIELDS) {
            if (step[field] !== undefined && typeof step[field] !== 'string') fail(`${label}/chronology[${index}].${field}: 必须是字符串`);
          }
          if (!isNonEmptyString(step.title) || !isNonEmptyString(step.text)) warn(`${label}/chronology[${index}]: title/text 缺失，属于既有内容债务`);
        }
        if (!isNonEmptyString(step?.marker)) warn(`${label}/chronology[${index}]: marker 缺失，属于既有内容债务`);
      }
      if (event.sourceCount !== sourceWorkCount(detail)) fail(`${label}: sourceCount 不等于独立史料作品数`);
    }
    if (details[event.id] && ['narrative', 'placeNote', 'background', 'factors', 'immediateAftermath', 'longTermImpact'].some((key) => key in details[event.id])) fail(`${label}: 详情仍含 schema v3 已删除字段`);
    if (event.sourceCount < 2) warn(`${label}: 只有 ${event.sourceCount} 部独立史料作品`);
    const periodMatches = dynasty.periods.filter((period) => event.year >= period.start && event.year <= period.end);
    if (periodMatches.length !== 1) fail(`${label}: 必须且只能落入一个时期，实际 ${periodMatches.length}`);
  }
  validateGraph(events, new Set(events.map((event) => event.id)), dynasty.slug);
  if (dynasty.counts?.events !== events.length || dynasty.counts?.details !== Object.keys(details).length || dynasty.counts?.processes !== Object.keys(processes).length || dynasty.counts?.people !== Object.keys(people).length) fail(`${dynasty.id}: manifest counts 与分片实数不一致`);

  const eventIdBySlug = new Map(events.map((event) => [String(event.id), event.id]));
  for (const [eventId, process] of Object.entries(processes)) {
    processCount += 1;
    validateAllowedFields(process, PROCESS_FIELDS, `${dynasty.id}/${eventId}/process`);
    const expectedEventId = eventIdBySlug.get(eventId);
    if (!Number.isInteger(process.eventId) || process.eventId !== expectedEventId) fail(`${dynasty.id}/${eventId}: process.eventId 必须等于该事件的整型主键 ${expectedEventId}`);
    if (!isNonEmptyString(process.title) || !isNonEmptyString(process.span) || !isNonEmptyString(process.overview) || !['standard', 'deep'].includes(process.granularity)) fail(`${dynasty.id}/${eventId}: process 标题、跨度、概述或 granularity 非法`);
    const subevents = process.subevents;
    if (!Array.isArray(subevents) || subevents.length === 0) {
      fail(`${dynasty.id}/${eventId}: process.subevents 必须是非空数组`);
      continue;
    }
    const subIds = new Set(subevents.map((subevent) => subevent.id));
    const sequences = subevents.map((subevent) => subevent.sequence);
    if (sequences.join('|') !== subevents.map((_, index) => index + 1).join('|')) fail(`${dynasty.id}/${eventId}: sequence 必须按数组顺序连续`);
    if (subIds.size !== subevents.length) fail(`${dynasty.id}/${eventId}: 子事件 ID 重复`);
    for (const subevent of subevents) {
      validateAllowedFields(subevent, SUBEVENT_FIELDS, `${dynasty.id}/${eventId}/${subevent.id}`);
      if (globalSubeventIds.has(subevent.id)) fail(`${dynasty.id}/${eventId}/${subevent.id}: 全站子事件 ID 重复`);
      globalSubeventIds.add(subevent.id);
      if (subevent.parentEventId !== process.eventId) fail(`${dynasty.id}/${eventId}/${subevent.id}: parentEventId 必须等于所属过程的整型 eventId`);
      if (!Number.isInteger(subevent.sequence) || subevent.sequence < 1) fail(`${dynasty.id}/${eventId}/${subevent.id}: sequence 必须是正整数`);
      if (!Number.isInteger(subevent.id) || !isNonEmptyString(subevent.phase) || !isNonEmptyString(subevent.date) || !isNonEmptyString(subevent.title) || !isNonEmptyString(subevent.narrative)) fail(`${dynasty.id}/${eventId}/${subevent.id}: 子事件必填文本字段缺失`);
      validateUniqueStringArray(subevent.places, `${dynasty.id}/${eventId}/${subevent.id}: places`);
      if (!['confirmed', 'probable', 'contested'].includes(subevent.certainty)) fail(`${dynasty.id}/${eventId}/${subevent.id}: certainty 非法`);
      validateStringArray(subevent.disputes, `${dynasty.id}/${eventId}/${subevent.id}: disputes`);
      validateEvidence(subevent.evidence, `${dynasty.id}/${eventId}/${subevent.id}`);
      if (!Array.isArray(subevent.actorActions)) fail(`${dynasty.id}/${eventId}/${subevent.id}: actorActions 必须是数组`);
      for (const [index, action] of (subevent.actorActions || []).entries()) {
        validateAllowedFields(action, ACTION_FIELDS, `${dynasty.id}/${eventId}/${subevent.id}/actorActions[${index}]`);
        if (!action || typeof action !== 'object' || ['personName', 'role', 'action', 'result'].some((key) => !isNonEmptyString(action[key])) || !Number.isInteger(action.personId)) fail(`${dynasty.id}/${eventId}/${subevent.id}/actorActions[${index}]: 人物行动字段不完整或 personId 非整型`);
        if (action?.target !== undefined && !isNonEmptyString(action.target)) fail(`${dynasty.id}/${eventId}/${subevent.id}/actorActions[${index}]: target 必须是非空字符串`);
      }
      validateTemporal(subevent, `${dynasty.id}/${eventId}/${subevent.id}`, false, subevent.date || '', subevent.disputes || []);
      for (const predecessorId of subevent.afterEventIds || []) {
        const predecessor = subevents.find((candidate) => candidate.id === predecessorId);
        if (predecessor && predecessor.sequence >= subevent.sequence) fail(`${dynasty.id}/${eventId}/${subevent.id}: afterEventIds 与 sequence 方向冲突`);
      }
    }
    for (let leftIndex = 0; leftIndex < subevents.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < subevents.length; rightIndex += 1) {
        const comparison = compareComparableDates(subevents[leftIndex], subevents[rightIndex]);
        if (comparison !== null && comparison > 0) fail(`${dynasty.id}/${eventId}: 可比日期与 sequence 冲突：${subevents[leftIndex].id} -> ${subevents[rightIndex].id}`);
      }
    }
    validateGraph(subevents, new Set(subevents.map((subevent) => subevent.id)), `${dynasty.id}/${eventId}/subevents`);
    subEventCount += subevents.length;
  }
  eventCount += events.length;
  detailCount += Object.keys(details).length;
  dynastyPersonCount += Object.keys(people).length;
}

function validatePeopleStories(people, label) {
  for (const [personId, person] of Object.entries(people)) {
    if (person.story !== undefined && !Array.isArray(person.story)) fail(`${label}/people/${personId}: story 必须是数组`);
    for (const story of person.story || []) {
      if (typeof story === 'string') {
        fail(`${label}/people/${personId}: story ${story} 仍是旧式字符串引用`);
        continue;
      }
      const event = authoritativeEvents.get(story.id);
      if (!event) fail(`${label}/people/${personId}: story 引用不存在 ${story.id}`);
      else if (JSON.stringify(story) !== JSON.stringify(projectStory(event))) fail(`${label}/people/${personId}: story ${story.id} 未同步权威事件`);
    }
    if (person.processActions !== undefined && !Array.isArray(person.processActions)) fail(`${label}/people/${personId}: processActions 必须是数组`);
    for (const [index, action] of (person.processActions || []).entries()) {
      const actionLabel = `${label}/people/${personId}/processActions[${index}]`;
      validateAllowedFields(action, PERSON_PROCESS_ACTION_FIELDS, actionLabel);
      if (!action || typeof action !== 'object' || ['processTitle', 'date', 'title', 'role', 'action', 'result'].some((key) => !isNonEmptyString(action[key])) || !Number.isInteger(action.processId) || !Number.isInteger(action.subEventId)) fail(`${actionLabel}: 字段不完整或 processId/subEventId 非整型`);
    }
  }
}

for (const dynasty of manifest.dynasties) {
  validatePeopleStories(await readJson(path.join(DATA_ROOT, dynasty.slug, 'people.json')), dynasty.slug);
}
const sharedPeople = await readJson(path.join(DATA_ROOT, 'shared', 'people.json'));
validatePeopleStories(sharedPeople, 'shared');

const packageJson = await readJson(path.join(SITE_ROOT, 'package.json'));
if (packageJson.version !== manifest.version) fail(`package.version ${packageJson.version} 与 manifest.version ${manifest.version} 不一致`);
const indexHtml = await readFile(path.join(SITE_ROOT, 'index.html'), 'utf8');
const pageVersion = indexHtml.match(/<span class="version" id="version">([^<]+)<\/span>/u)?.[1];
if (pageVersion !== manifest.version) fail(`页面版本 ${pageVersion || '缺失'} 与 manifest.version ${manifest.version} 不一致`);
const inlineScript = indexHtml.match(/<script>([\s\S]*)<\/script>/)?.[1];
if (!inlineScript) fail('index.html 缺少内联运行脚本');
else {
  try { Function(inlineScript); } catch (error) { fail(`index.html 脚本语法错误：${error.message}`); }
}

if (eventCount !== manifest.eventCount) fail(`manifest.eventCount=${manifest.eventCount}，实际 ${eventCount}`);
const personCount = dynastyPersonCount + Object.keys(sharedPeople).length;
if (personCount !== manifest.personCount) fail(`manifest.personCount=${manifest.personCount}，实际 ${personCount}`);
if (subEventCount !== manifest.subEventCount) fail(`manifest.subEventCount=${manifest.subEventCount}，实际 ${subEventCount}`);
if (detailCount !== eventCount) fail(`详情数 ${detailCount} 与事件数 ${eventCount} 不等`);

console.log(`validated: ${eventCount} events, ${detailCount} details, ${processCount} processes, ${subEventCount} subevents`);
console.log(`content warnings: ${warnings.length}`);
for (const warning of warnings.slice(0, 20)) console.log(`WARN ${warning}`);
if (warnings.length > 20) console.log(`WARN ... ${warnings.length - 20} more`);
if (errors.length) {
  for (const error of errors) console.error(`ERROR ${error}`);
  process.exitCode = 1;
} else {
  console.log('schema v4: PASS');
}
