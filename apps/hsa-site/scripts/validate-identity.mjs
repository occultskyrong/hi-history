#!/usr/bin/env node
// ADR-0002：整型主键与 ID 化关联的引用完整性门禁。
// 校验主键唯一且落在正确号段、所有外键可解析、无自环、peopleIds 与 people 展示名一致。

import { readFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const BIOS_ROOT = path.join(SITE_ROOT, 'data', 'biographies');

const SEG = {
  dynasty: 1_000_000,
  period: 2_000_000,
  event: 3_000_000,
  subEvent: 4_000_000,
  detail: 5_000_000,
  process: 6_000_000,
  person: 7_000_000,
  biography: 8_000_000,
  lifeEntry: 8_100_000,
  claim: 8_200_000,
  citation: 8_300_000,
  source: 8_400_000,
};

const errors = [];
const fail = (message) => errors.push(message);
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const isInt = (value) => Number.isInteger(value);
const inSegment = (value, kind) => isInt(value) && value > SEG[kind] && value < SEG[kind] + 100_000;

function claimId(kind, value, label, seen) {
  if (!isInt(value)) {
    fail(`${label}: ${kind} 主键必须是整型，实际 ${JSON.stringify(value)}`);
    return;
  }
  if (!inSegment(value, kind)) fail(`${label}: ${kind} 主键 ${value} 不在号段 ${SEG[kind]}..${SEG[kind] + 99_999}`);
  if (seen.has(value)) fail(`${label}: ${kind} 主键 ${value} 重复`);
  else seen.add(value);
}

const dynastyIds = new Set();
const periodIds = new Set();
const eventIds = new Set();
const subEventIds = new Set();
const detailIds = new Set();
const processIds = new Set();
const personIds = new Set();
const seen = {
  dynasty: dynastyIds,
  period: periodIds,
  event: eventIds,
  subEvent: subEventIds,
  detail: detailIds,
  process: processIds,
  person: personIds,
};
const personNameById = new Map();

const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
for (const dynasty of manifest.dynasties) {
  claimId('dynasty', dynasty.dynastyId, `manifest/dynasties/${dynasty.id}`, seen.dynasty);
  for (const period of dynasty.periods) {
    claimId('period', period.periodId, `manifest/dynasties/${dynasty.id}/periods/${period.id}`, seen.period);
  }
}

const dynastyDirs = [...manifest.dynasties.map((d) => d.id), 'shared'].filter((id) => existsSync(path.join(DATA_ROOT, id)));
const dynastyIdBySlug = new Map(manifest.dynasties.map((d) => [d.id, d.dynastyId]));
const periodIdsByDynasty = new Map(manifest.dynasties.map((d) => [d.id, new Set(d.periods.map((p) => p.periodId))]));

const files = { events: [], details: [], processes: [], people: [] };
for (const dir of dynastyDirs) {
  const base = path.join(DATA_ROOT, dir);
  if (existsSync(path.join(base, 'events.json'))) files.events.push([dir, await readJson(path.join(base, 'events.json'))]);
  if (existsSync(path.join(base, 'details.json'))) files.details.push([dir, await readJson(path.join(base, 'details.json'))]);
  if (existsSync(path.join(base, 'processes.json'))) files.processes.push([dir, await readJson(path.join(base, 'processes.json'))]);
  if (existsSync(path.join(base, 'people.json'))) files.people.push([dir, await readJson(path.join(base, 'people.json'))]);
}

for (const [dir, events] of files.events) {
  for (const event of events) {
    const label = `${dir}/events/${event.id}`;
    claimId('event', event.eventId, label, seen.event);
    if (event.dynastyId !== undefined && !dynastyIdBySlug.has(dir)) {
      if (!dynastyIds.has(event.dynastyId)) fail(`${label}: dynastyId ${event.dynastyId} 不存在`);
    } else if (event.dynastyId !== undefined && event.dynastyId !== dynastyIdBySlug.get(dir)) {
      fail(`${label}: dynastyId ${event.dynastyId} 与所在分片 ${dir}(${dynastyIdBySlug.get(dir)}) 不符`);
    }
    if (event.periodId !== null && event.periodId !== undefined) {
      const allowed = periodIdsByDynasty.get(dir);
      if (allowed && !allowed.has(event.periodId)) fail(`${label}: periodId ${event.periodId} 不属于本朝代`);
    }
    for (const id of event.afterEventIds || []) {
      if (!isInt(id)) fail(`${label}: afterEventIds 含非整型 ${JSON.stringify(id)}`);
    }
    if ((event.afterEventIds || []).includes(event.eventId)) fail(`${label}: afterEventIds 自环`);
  }
}

for (const [dir, details] of files.details) {
  for (const [eventSlug, detail] of Object.entries(details)) {
    const label = `${dir}/details/${eventSlug}`;
    claimId('detail', detail.detailId, label, seen.detail);
    if (!isInt(detail.eventId)) fail(`${label}: eventId 必须是整型`);
  }
}

for (const [dir, processes] of files.processes) {
  for (const [eventSlug, process] of Object.entries(processes)) {
    const label = `${dir}/processes/${eventSlug}`;
    claimId('process', process.processId, label, seen.process);
    if (!isInt(process.eventId)) fail(`${label}: eventId 必须是整型`);
    for (const sub of process.subevents || []) {
      const subLabel = `${label}/subevents/${sub.id}`;
      claimId('subEvent', sub.subEventId, subLabel, seen.subEvent);
      if (!isInt(sub.parentEventId)) fail(`${subLabel}: parentEventId 必须是整型`);
      if (sub.parentEventId !== process.eventId) fail(`${subLabel}: parentEventId 与所属过程 eventId 不一致`);
      for (const id of sub.afterEventIds || []) if (!isInt(id)) fail(`${subLabel}: afterEventIds 含非整型 ${JSON.stringify(id)}`);
      if ((sub.afterEventIds || []).includes(sub.subEventId)) fail(`${subLabel}: afterEventIds 自环`);
      for (const action of sub.actorActions || []) {
        if (action.personId === null || action.personId === undefined) {
          fail(`${subLabel}: actorActions.personId 未解析（personSlug=${action.personSlug}）`);
          continue;
        }
        if (!isInt(action.personId)) fail(`${subLabel}: actorActions.personId 必须是整型`);
      }
    }
  }
}

for (const [dir, people] of files.people) {
  for (const [key, record] of Object.entries(people)) {
    const profile = record.profile || {};
    const label = `${dir}/people/${key}`;
    claimId('person', profile.personId, label, seen.person);
    if (profile.personId !== undefined) personNameById.set(profile.personId, profile.name);
    if (record.detail?.personId !== undefined && record.detail.personId !== profile.personId) {
      fail(`${label}: detail.personId 与 profile.personId 不一致`);
    }
    for (const id of record.storyEventIds || []) if (!isInt(id)) fail(`${label}: storyEventIds 含非整型 ${JSON.stringify(id)}`);
    if ((record.story || []).length !== (record.storyEventIds || []).length) {
      fail(`${label}: story 条数 ${(record.story || []).length} 与 storyEventIds 条数 ${(record.storyEventIds || []).length} 不一致`);
    }
  }
}

// 事件外键解析（事件主键已全部登记后统一校验）
const allEventIds = eventIds;
for (const [dir, events] of files.events) {
  for (const event of events) {
    const label = `${dir}/events/${event.id}`;
    for (const id of event.afterEventIds || []) if (!allEventIds.has(id)) fail(`${label}: afterEventIds 指向不存在事件 ${id}`);
    for (const id of event.peopleIds || []) {
      if (!personIds.has(id)) fail(`${label}: peopleIds 指向不存在人物 ${id}`);
    }
    const declared = new Set(event.people || []);
    for (const id of event.peopleIds || []) {
      const name = personNameById.get(id);
      if (name && !declared.has(name)) fail(`${label}: peopleIds 对应姓名 ${name} 不在 people 展示名中`);
    }
  }
}
for (const [dir, details] of files.details) {
  for (const [eventSlug, detail] of Object.entries(details)) {
    if (!allEventIds.has(detail.eventId)) fail(`${dir}/details/${eventSlug}: eventId ${detail.eventId} 不存在`);
  }
}
for (const [dir, processes] of files.processes) {
  for (const [eventSlug, process] of Object.entries(processes)) {
    if (!allEventIds.has(process.eventId)) fail(`${dir}/processes/${eventSlug}: eventId ${process.eventId} 不存在`);
  }
}
for (const [dir, people] of files.people) {
  for (const [key, record] of Object.entries(people)) {
    for (const id of record.storyEventIds || []) {
      if (!allEventIds.has(id)) fail(`${dir}/people/${key}: storyEventIds 指向不存在事件 ${id}`);
    }
  }
}

// 传记
let bioCount = 0;
if (existsSync(BIOS_ROOT)) {
  const seenIds = { biography: new Set(), lifeEntry: new Set(), claim: new Set(), citation: new Set(), source: new Set() };
  for (const entry of readdirSync(BIOS_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const base = path.join(BIOS_ROOT, entry.name);
    const read = async (name) => (existsSync(path.join(base, name)) ? readJson(path.join(base, name)) : null);
    const bio = await read('biography.json');
    if (!bio) continue;
    bioCount += 1;
    claimId('biography', bio.biographyId, `biographies/${entry.name}`, seenIds.biography);
    if (!personIds.has(bio.personId)) fail(`biographies/${entry.name}: personId ${bio.personId} 不存在`);

    const lifeEntries = (await read('life-entries.json')) || [];
    const claims = (await read('claims.json')) || [];
    const citations = (await read('citations.json')) || [];
    const sources = (await read('sources.json')) || [];
    for (const item of lifeEntries) claimId('lifeEntry', item.lifeEntryId, `biographies/${entry.name}/life-entries/${item.id}`, seenIds.lifeEntry);
    for (const item of claims) claimId('claim', item.claimId, `biographies/${entry.name}/claims/${item.id}`, seenIds.claim);
    for (const item of citations) claimId('citation', item.citationId, `biographies/${entry.name}/citations/${item.id}`, seenIds.citation);
    for (const item of sources) claimId('source', item.sourceId, `biographies/${entry.name}/sources/${item.id}`, seenIds.source);

    const lifeEntryIdSet = new Set(lifeEntries.map((i) => i.lifeEntryId));
    const claimIdSet = new Set(claims.map((i) => i.claimId));
    const citationIdSet = new Set(citations.map((i) => i.citationId));
    const sourceIdSet = new Set(sources.map((i) => i.sourceId));
    for (const id of bio.entryIds || []) if (!lifeEntryIdSet.has(id)) fail(`biographies/${entry.name}: entryIds 指向不存在条目 ${id}`);
    for (const chapter of bio.chapters || []) for (const id of chapter.entryIds || []) if (!lifeEntryIdSet.has(id)) fail(`biographies/${entry.name}/chapters/${chapter.id}: entryIds 指向不存在条目 ${id}`);
    for (const item of lifeEntries) {
      for (const paragraph of item.paragraphs || []) {
        for (const id of paragraph.claimIds || []) {
          if (!isInt(id)) fail(`biographies/${entry.name}/life-entries/${item.id}: 段落 claimIds 含非整型 ${JSON.stringify(id)}`);
          else if (!claimIdSet.has(id)) fail(`biographies/${entry.name}/life-entries/${item.id}: 段落 claimIds 指向不存在断言 ${id}`);
        }
      }
      for (const id of item.claimIds || []) if (!claimIdSet.has(id)) fail(`biographies/${entry.name}/life-entries/${item.id}: claimIds 指向不存在断言 ${id}`);
      for (const id of item.afterEntryIds || []) if (!lifeEntryIdSet.has(id)) fail(`biographies/${entry.name}/life-entries/${item.id}: afterEntryIds 指向不存在条目 ${id}`);
    }
    for (const item of claims) for (const id of item.alternativeClaimIds || []) if (!claimIdSet.has(id)) fail(`biographies/${entry.name}/claims/${item.id}: alternativeClaimIds 指向不存在断言 ${id}`);
    for (const item of citations) if (item.sourceId !== undefined && !sourceIdSet.has(item.sourceId)) fail(`biographies/${entry.name}/citations/${item.id}: sourceId 指向不存在史源 ${item.sourceId}`);
  }
}

const counts = {
  dynasty: seen.dynasty.size,
  period: seen.period.size,
  event: seen.event.size,
  subEvent: seen.subEvent.size,
  detail: seen.detail.size,
  process: seen.process.size,
  person: seen.person.size,
  biography: bioCount,
};
console.log(`identity: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
if (errors.length) {
  for (const error of errors.slice(0, 40)) console.error(`ERROR ${error}`);
  if (errors.length > 40) console.error(`ERROR ... ${errors.length - 40} more`);
  process.exitCode = 1;
} else {
  console.log('identity: PASS');
}
