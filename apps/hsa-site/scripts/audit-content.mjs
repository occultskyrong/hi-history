import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRootArgument = process.argv.indexOf('--data-root');
const DATA_ROOT = dataRootArgument >= 0
  ? path.resolve(process.argv[dataRootArgument + 1] || '')
  : path.join(SITE_ROOT, 'data', 'dynasties');
const dynastyDirs = (await readdir(DATA_ROOT, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && entry.name !== 'shared')
  .map((entry) => entry.name);
const banned = /本条|这里只|不把|不能把|由此(?:可见|说明|认为|推断)|这说明|意味着|具有重要意义|此后仍需|不是.{0,40}而是|并非.{0,40}而是/;
const placeholderEvidence = /(?:卷0?XX\b|检索入口)/i;
const boilerplate = /事件持续发展|后续发展见相关记载|对当时政局产生了直接影响|具体过程见相关史料|相关人物参与其中/;
const counts = {
  events: 0,
  sourceUnder2: 0,
  invalidEvidenceUrl: 0,
  duplicateEvidenceUrl: 0,
  summaryShort: 0,
  summaryLong: 0,
  chronologyUnder2: 0,
  chronologyIncomplete: 0,
  bannedSummary: 0,
  bannedDetail: 0,
  placeholderEvidence: 0,
  boilerplateDetail: 0,
  exactRepeat: 0,
  repeatHigh: 0,
  repeatReview: 0,
  subeventUnder180: 0,
  subeventOver700: 0,
  personActionProjection: 0,
  deprecatedSubeventField: 0,
  scoreMetadataMissing: 0,
  topicsMissing: 0,
  eventPersonProjection: 0,
  actorPersonMissing: 0,
  actorPersonNameMismatch: 0,
  orphanPersonAction: 0
};
const samples = Object.fromEntries(Object.keys(counts).slice(1).map((key) => [key, []]));
const baselineArgument = process.argv.indexOf('--baseline');
const writeBaselineArgument = process.argv.indexOf('--write-baseline');
const includeAll = process.argv.includes('--all') || baselineArgument >= 0 || writeBaselineArgument >= 0;
const issues = Object.fromEntries(Object.keys(counts).slice(1).map((key) => [key, []]));
const byDynasty = {};
let currentDynastyId = '';
const normalize = (text) => String(text ?? '').normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');
const fingerprint = (value) => createHash('sha256')
  .update(JSON.stringify(value))
  .digest('base64url')
  .slice(0, 16);
const grams = (text) => {
  const value = normalize(text);
  const set = new Set();
  for (let index = 0; index <= value.length - 3; index += 1) set.add(value.slice(index, index + 3));
  return set;
};
const remember = (key, event, subEventId = null, locator = '', value = null, fingerprintValue = null) => {
  const issue = { dynastyId: currentDynastyId, id: event.id, title: event.title };
  if (subEventId) issue.subEventId = subEventId;
  if (locator) issue.locator = locator;
  if (Number.isFinite(value)) issue.value = value;
  issue.fingerprint = fingerprint(fingerprintValue ?? [key, value]);
  if (samples[key].length < 5) samples[key].push(issue);
  if (includeAll) issues[key].push(issue);
};
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const readBaseline = async (file) => {
  const raw = await readFile(file, 'utf8');
  return file.endsWith('.gz.b64')
    ? JSON.parse(gunzipSync(Buffer.from(raw.trim(), 'base64')).toString('utf8'))
    : JSON.parse(raw);
};
const validEvidenceUrl = (value) => typeof value === 'string' && /^https?:\/\/\S+$/iu.test(value);
const recordEvidenceIssues = (evidence, event, subEventId = null, scope = 'detail') => {
  const seenUrls = new Set();
  for (const [index, item] of (evidence || []).entries()) {
    const locator = `${scope}.evidence[${index}]`;
    if (!validEvidenceUrl(item?.url)) {
      counts.invalidEvidenceUrl += 1;
      byDynasty[currentDynastyId].invalidEvidenceUrl += 1;
      remember('invalidEvidenceUrl', event, subEventId, `${locator}.url`, null, [item?.title, item?.url]);
    } else if (seenUrls.has(item.url)) {
      counts.duplicateEvidenceUrl += 1;
      byDynasty[currentDynastyId].duplicateEvidenceUrl += 1;
      remember('duplicateEvidenceUrl', event, subEventId, `${locator}.url`, null, [item?.title, item?.url]);
    } else seenUrls.add(item.url);
    if (placeholderEvidence.test(`${item?.title ?? ''} ${item?.url ?? ''}`)) {
      counts.placeholderEvidence += 1;
      byDynasty[currentDynastyId].placeholderEvidence += 1;
      remember('placeholderEvidence', event, subEventId, locator, null, [item?.title, item?.url]);
    }
  }
};
const issueKey = (issue) => `${issue.dynastyId}\u0000${issue.id}\u0000${issue.subEventId || ''}\u0000${issue.locator || ''}`;
const severityRegression = (type, current, approved) => {
  if (!Number.isFinite(current.value) || !Number.isFinite(approved?.value)) return false;
  if (['summaryShort', 'chronologyUnder2', 'subeventUnder180'].includes(type)) return current.value < approved.value;
  if (['summaryLong', 'repeatHigh', 'repeatReview', 'subeventOver700', 'boilerplateDetail'].includes(type)) return current.value > approved.value + 0.000001;
  return false;
};

const shardData = new Map(await Promise.all(dynastyDirs.map(async (dynastyId) => {
  const root = path.join(DATA_ROOT, dynastyId);
  const [events, details, processes, people] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json')),
    readJson(path.join(root, 'people.json'))
  ]);
  return [dynastyId, { events, details, processes, people }];
})));
const sharedPeople = await readJson(path.join(DATA_ROOT, 'shared', 'people.json'));
const globalPeopleById = new Map();
// ADR-0002：actorActions.personId 已改为整型主键，另建整型索引供引用解析
const globalPeopleByIntId = new Map();
const globalProcesses = new Map();
const globalEvents = new Map();
for (const [dynastyId, data] of shardData) {
  for (const event of data.events) globalEvents.set(event.id, { ...event, dynastyId });
  // ADR-0002：过程同时按事件 slug 与整型 eventId 登记，便于整型外键解析
  for (const [eventId, process] of Object.entries(data.processes)) {
    const record = { ...process, dynastyId };
    globalProcesses.set(eventId, record);
    if (Number.isInteger(process.eventId)) globalProcesses.set(process.eventId, record);
  }
  for (const [personId, person] of Object.entries(data.people)) {
    if (!globalPeopleById.has(personId)) globalPeopleById.set(personId, []);
    globalPeopleById.get(personId).push({ person, dynastyId });
    const intId = person?.profile?.personId;
    if (Number.isInteger(intId)) {
      if (!globalPeopleByIntId.has(intId)) globalPeopleByIntId.set(intId, []);
      globalPeopleByIntId.get(intId).push({ person, dynastyId });
    }
  }
}
for (const [personId, person] of Object.entries(sharedPeople)) {
  if (!globalPeopleById.has(personId)) globalPeopleById.set(personId, []);
  globalPeopleById.get(personId).push({ person, dynastyId: 'shared' });
}

for (const dynastyId of dynastyDirs) {
  currentDynastyId = dynastyId;
  byDynasty[dynastyId] = Object.fromEntries(Object.keys(counts).map((key) => [key, 0]));
  const { events, details, processes, people } = shardData.get(dynastyId);
  const visiblePersonNames = new Set([...Object.values(people), ...Object.values(sharedPeople)].map((person) => person?.profile?.name).filter(Boolean));
  for (const event of events) {
    counts.events += 1;
    byDynasty[dynastyId].events += 1;
    const detail = details[event.id];
    const process = processes[event.id];
    if (event.sourceCount < 2) { counts.sourceUnder2 += 1; byDynasty[dynastyId].sourceUnder2 += 1; remember('sourceUnder2', event, null, 'sourceCount', event.sourceCount, [event.sourceCount, detail?.evidence]); }
    const summaryLength = [...normalize(event.summary)].length;
    if (summaryLength < 50) { counts.summaryShort += 1; byDynasty[dynastyId].summaryShort += 1; remember('summaryShort', event, null, 'summary', summaryLength, normalize(event.summary)); }
    if (summaryLength > 180) { counts.summaryLong += 1; byDynasty[dynastyId].summaryLong += 1; remember('summaryLong', event, null, 'summary', summaryLength, normalize(event.summary)); }
    if (banned.test(event.summary ?? '')) { counts.bannedSummary += 1; byDynasty[dynastyId].bannedSummary += 1; remember('bannedSummary', event, null, 'summary', null, normalize(event.summary)); }
    if (!event.topics?.length) {
      counts.topicsMissing += 1;
      byDynasty[dynastyId].topicsMissing += 1;
      remember('topicsMissing', event, null, 'topics', null, event.topics);
    }
    for (const [personIndex, personName] of (event.people || []).entries()) {
      if (visiblePersonNames.has(personName)) continue;
      counts.eventPersonProjection += 1;
      byDynasty[dynastyId].eventPersonProjection += 1;
      remember('eventPersonProjection', event, null, `people[${personIndex}]:${personName}`, null, personName);
    }
    if (!event.impactScore?.primaryRelation) {
      counts.scoreMetadataMissing += 1;
      byDynasty[dynastyId].scoreMetadataMissing += 1;
      remember('scoreMetadataMissing', event, null, 'impactScore.primaryRelation', null, event.impactScore);
    }
    if (event.impactScore?.status === 'rated' && !event.impactScore.evidence) {
      counts.scoreMetadataMissing += 1;
      byDynasty[dynastyId].scoreMetadataMissing += 1;
      remember('scoreMetadataMissing', event, null, 'impactScore.evidence', null, event.impactScore);
    }
    if (!process && (detail?.chronology?.length ?? 0) < 2) { counts.chronologyUnder2 += 1; byDynasty[dynastyId].chronologyUnder2 += 1; remember('chronologyUnder2', event, null, 'chronology', detail?.chronology?.length ?? 0, detail?.chronology); }
    if (!process) {
      for (const [index, step] of (detail?.chronology || []).entries()) {
        for (const field of ['marker', 'title', 'text']) {
          if (String(step?.[field] || '').trim()) continue;
          counts.chronologyIncomplete += 1;
          byDynasty[dynastyId].chronologyIncomplete += 1;
          remember('chronologyIncomplete', event, null, `chronology[${index}].${field}`, null, step);
        }
      }
    }
    const detailText = process
      ? (process.subevents ?? []).map((item) => item.narrative ?? '').join('')
      : (detail?.chronology ?? []).map((item) => item.text ?? '').join('');
    if (banned.test(detailText)) { counts.bannedDetail += 1; byDynasty[dynastyId].bannedDetail += 1; remember('bannedDetail', event, null, process ? 'subevents.narrative' : 'chronology.text', null, normalize(detailText)); }
    if (process && banned.test(process.overview ?? '')) { counts.bannedDetail += 1; byDynasty[dynastyId].bannedDetail += 1; remember('bannedDetail', event, null, 'process.overview', null, normalize(process.overview)); }
    recordEvidenceIssues(detail?.evidence, event, null, 'detail');
    const boilerplateCount = (detailText.match(new RegExp(boilerplate.source, 'gu')) || []).length;
    if (boilerplateCount) {
      counts.boilerplateDetail += 1;
      byDynasty[dynastyId].boilerplateDetail += 1;
      remember('boilerplateDetail', event, null, 'detail-text', boilerplateCount, normalize(detailText));
    }
    if (normalize(detailText) === normalize(event.summary)) { counts.exactRepeat += 1; byDynasty[dynastyId].exactRepeat += 1; remember('exactRepeat', event, null, 'detail-vs-summary', null, [normalize(event.summary), normalize(detailText)]); }
    const detailGrams = grams(detailText);
    const summaryGrams = grams(event.summary);
    if (detailGrams.size) {
      let overlap = 0;
      for (const gram of detailGrams) if (summaryGrams.has(gram)) overlap += 1;
      const repeat = overlap / detailGrams.size;
      if (repeat >= 0.75) { counts.repeatHigh += 1; byDynasty[dynastyId].repeatHigh += 1; remember('repeatHigh', event, null, 'detail-vs-summary', repeat, [normalize(event.summary), normalize(detailText)]); }
      else if (repeat >= 0.55) { counts.repeatReview += 1; byDynasty[dynastyId].repeatReview += 1; remember('repeatReview', event, null, 'detail-vs-summary', repeat, [normalize(event.summary), normalize(detailText)]); }
    }
    for (const subevent of process?.subevents || []) {
      recordEvidenceIssues(subevent.evidence, event, subevent.id, 'subevent');
      const length = [...normalize(subevent.narrative)].length;
      if (length < 180) { counts.subeventUnder180 += 1; byDynasty[dynastyId].subeventUnder180 += 1; remember('subeventUnder180', event, subevent.id, 'narrative', length, normalize(subevent.narrative)); }
      if (length > 700) { counts.subeventOver700 += 1; byDynasty[dynastyId].subeventOver700 += 1; remember('subeventOver700', event, subevent.id, 'narrative', length, normalize(subevent.narrative)); }
      for (const field of ['summary', 'consequence', 'transition']) {
        if (!(field in subevent)) continue;
        counts.deprecatedSubeventField += 1;
        byDynasty[dynastyId].deprecatedSubeventField += 1;
        remember('deprecatedSubeventField', event, subevent.id, field, null, subevent[field]);
      }
    }
    for (const subevent of process?.subevents || []) {
      for (const [actionIndex, action] of (subevent.actorActions || []).entries()) {
        const personCandidates = (Number.isInteger(action.personId) ? globalPeopleByIntId.get(action.personId) : globalPeopleById.get(action.personId)) || [];
        if (!personCandidates.length) {
          counts.actorPersonMissing += 1;
          byDynasty[dynastyId].actorPersonMissing += 1;
          remember('actorPersonMissing', event, subevent.id, `actorActions[${actionIndex}]:${action.personId || ''}`, null, action);
        } else if (!personCandidates.some(({ person }) => person?.profile?.name === action.personName)) {
          counts.actorPersonNameMismatch += 1;
          byDynasty[dynastyId].actorPersonNameMismatch += 1;
          remember('actorPersonNameMismatch', event, subevent.id, `actorActions[${actionIndex}]:${action.personId || ''}`, null, action);
        }
        const projected = personCandidates.some(({ person }) => person?.processActions?.some((item) => item.processId === process.eventId
          && item.processTitle === process.title
          && (item.subEventId === subevent.id || item.subEventId === subevent.subEventId)
          && item.date === subevent.date
          && item.title === subevent.title
          && item.role === action.role
          && item.action === action.action
          && item.result === action.result));
        if (!projected) {
          counts.personActionProjection += 1;
          byDynasty[dynastyId].personActionProjection += 1;
          remember('personActionProjection', event, subevent.id, `actorActions[${actionIndex}]:${action.personId || ''}`, null, [process.eventId, process.title, subevent.id, subevent.date, subevent.title, action]);
        }
      }
    }
  }
}

for (const [personId, candidates] of globalPeopleById) {
  for (const { person, dynastyId } of candidates) {
    for (const [actionIndex, action] of (person.processActions || []).entries()) {
      const process = globalProcesses.get(action.processId);
      const subevent = process?.subevents?.find((item) => item.id === action.subEventId || item.subEventId === action.subEventId);
      const exactActor = action.processTitle === process?.title
        && action.date === subevent?.date
        && action.title === subevent?.title
        && subevent?.actorActions?.some((item) => (item.personId === person?.profile?.personId || item.personId === personId)
          && item.role === action.role && item.action === action.action && item.result === action.result);
      if (exactActor) continue;
      currentDynastyId = dynastyId;
      if (!byDynasty[currentDynastyId]) byDynasty[currentDynastyId] = Object.fromEntries(Object.keys(counts).map((key) => [key, 0]));
      counts.orphanPersonAction += 1;
      byDynasty[currentDynastyId].orphanPersonAction += 1;
      const event = globalEvents.get(action.processId) || { id: action.processId || '(missing-process)', title: action.processTitle || '(missing-process)' };
      remember('orphanPersonAction', event, action.subEventId || null, `people[${personId}].processActions[${actionIndex}]`, null, [personId, action]);
    }
  }
}

const result = { counts, byDynasty, samples, ...(includeAll ? { issues } : {}) };
if (baselineArgument >= 0) {
  const baseline = await readBaseline(path.resolve(process.cwd(), process.argv[baselineArgument + 1] || ''));
  const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
  if (baseline.schemaVersion !== 1 || baseline.mode !== 'current-issues-must-match-baseline' || !baseline.issues || typeof baseline.issues !== 'object') {
    throw new Error('内容债务基线格式或模式不兼容');
  }
  if (baseline.baselineFor?.version !== manifest.version
    || baseline.baselineFor?.eventCount !== manifest.eventCount
    || baseline.baselineFor?.subEventCount !== manifest.subEventCount) {
    throw new Error('内容债务基线未绑定当前数据版本或数据量');
  }
  if (Object.keys(baseline.issues).sort().join('|') !== Object.keys(issues).sort().join('|')) throw new Error('内容债务基线的问题类型集合不完整');
  const regressions = {};
  const staleApprovals = {};
  const measurementChanges = {};
  let additionCount = 0;
  for (const key of Object.keys(issues)) {
    const approvedIssues = baseline.issues[key];
    if (!Array.isArray(approvedIssues)) throw new Error(`内容债务基线包含非法问题类型：${key}`);
    const approvedByIdentity = new Map(approvedIssues.map((issue) => [issueKey(issue), issue]));
    const currentByIdentity = new Map(issues[key].map((issue) => [issueKey(issue), issue]));
    if (approvedByIdentity.size !== approvedIssues.length || currentByIdentity.size !== issues[key].length) throw new Error(`内容问题身份重复：${key}`);
    const added = issues[key].filter((issue) => !approvedByIdentity.has(issueKey(issue)));
    const stale = approvedIssues.filter((issue) => !currentByIdentity.has(issueKey(issue)));
    const changed = issues[key].filter((issue) => {
      const approved = approvedByIdentity.get(issueKey(issue));
      if (!approved) return false;
      const currentHasValue = Number.isFinite(issue.value);
      const approvedHasValue = Number.isFinite(approved.value);
      return currentHasValue !== approvedHasValue
        || currentHasValue && Math.abs(issue.value - approved.value) > 0.000001
        || typeof issue.fingerprint !== 'string'
        || issue.fingerprint !== approved.fingerprint;
    });
    if (added.length) {
      regressions[key] = added;
      additionCount += added.length;
    }
    const worsened = changed.filter((issue) => severityRegression(key, issue, approvedByIdentity.get(issueKey(issue))));
    if (worsened.length) regressions[key] = [...(regressions[key] || []), ...worsened];
    if (stale.length) staleApprovals[key] = stale;
    if (changed.length) measurementChanges[key] = changed;
  }
  const regressionCount = Object.values(regressions).flat().length;
  const staleApprovalCount = Object.values(staleApprovals).flat().length;
  const measurementChangeCount = Object.values(measurementChanges).flat().length;
  result.baseline = {
    schemaVersion: baseline.schemaVersion,
    mode: 'current-issues-must-match-baseline',
    regressionCount,
    staleApprovalCount,
    measurementChangeCount,
    mismatchCount: additionCount + staleApprovalCount + measurementChangeCount,
    regressions,
    staleApprovals,
    measurementChanges
  };
  if (result.baseline.mismatchCount) process.exitCode = 1;
}
if (writeBaselineArgument >= 0) {
  const destination = path.resolve(process.cwd(), process.argv[writeBaselineArgument + 1] || '');
  const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
  const baseline = {
    schemaVersion: 1,
    baselineFor: { version: manifest.version, eventCount: manifest.eventCount, subEventCount: manifest.subEventCount },
    mode: 'current-issues-must-match-baseline',
    issues
  };
  await writeFile(destination, `${JSON.stringify(baseline, null, 2)}\n`);
}
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes('--strict') && Object.entries(counts).some(([key, value]) => key !== 'events' && value > 0)) process.exitCode = 1;
