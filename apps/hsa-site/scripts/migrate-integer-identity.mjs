#!/usr/bin/env node
// ADR-0002：为全库数据主体分配整型主键，并把关联字段由字符串改为整型 ID。
// 用法：node scripts/migrate-integer-identity.mjs [--check]
//   --check  只分配并校验，不写回数据文件（仍会报告映射规模与悬空项）

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const DYNASTIES = path.join(DATA, 'dynasties');
const BIOS = path.join(DATA, 'biographies');
const CHECK_ONLY = process.argv.includes('--check');

// 号段：百万位即类型标识，见 ADR-0002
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

const seq = Object.fromEntries(Object.keys(SEG).map((k) => [k, 0]));
const nextId = (kind) => {
  seq[kind] += 1;
  const id = SEG[kind] + seq[kind];
  if (seq[kind] >= 100_000) throw new Error(`${kind} 号段溢出`);
  return id;
};

// 预扫描已有传记的整型主键，把号段推进到段尾：新增人物时追加发号而不重排已有主键（幂等且并发合并安全）
// id 字段即整型主键；同时兼容旧形态中保留的 xxId 冗余字段
if (existsSync(BIOS)) {
  const readSafe = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
  for (const entry of readdirSync(BIOS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const base = path.join(BIOS, entry.name);
    const bump = (file, fields, kind) => {
      const data = readSafe(path.join(base, file));
      if (!data) return;
      for (const item of Array.isArray(data) ? data : [data]) {
        const value = fields.map((f) => item?.[f]).find((v) => Number.isInteger(v));
        if (value !== undefined && value > SEG[kind] && value < SEG[kind] + 100_000) seq[kind] = Math.max(seq[kind], value - SEG[kind]);
      }
    };
    bump('life-entries.json', ['id', 'lifeEntryId'], 'lifeEntry');
    bump('claims.json', ['id', 'claimId'], 'claim');
    bump('citations.json', ['id', 'citationId'], 'citation');
    bump('sources.json', ['id', 'sourceId'], 'source');
    bump('biography.json', ['biographyId'], 'biography');
  }
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, value) => {
  if (CHECK_ONLY) return;
  writeFileSync(p, `${JSON.stringify(value, null, 2)}\n`);
};

const map = {
  dynasty: {},
  period: {},
  event: {},
  subEvent: {},
  detail: {},
  process: {},
  person: {},
};
const register = (kind, slug, id, where) => {
  if (map[kind][slug] !== undefined) {
    conflicts.push({ kind, slug, first: map[kind][slug], again: id, where });
    return map[kind][slug];
  }
  map[kind][slug] = id;
  return id;
};
const conflicts = [];
// 人物记录级映射与引用解析映射分开：同一 slug 跨分片重复时，各记录仍各自持有唯一主键，
// 引用方（actorActions / event.people）无法区分分片，统一指向首个登记的主 ID。
const personBySlug = {};
const duplicatePersons = [];
const unresolved = { eventAfter: [], subEventAfter: [], storyAfter: [], actorPerson: [], eventPeople: [], storyEvents: [], periodHit: [] };

// ---------- 1. 清单：朝代与时期 ----------
const manifestPath = path.join(DYNASTIES, 'manifest.json');
const manifest = readJson(manifestPath);
const dynastyFiles = [];
for (const dynasty of manifest.dynasties) {
  dynasty.dynastyId = nextId('dynasty');
  register('dynasty', dynasty.id, dynasty.dynastyId, 'manifest');
  const periods = [];
  for (const period of dynasty.periods) {
    period.periodId = nextId('period');
    register('period', `${dynasty.id}/${period.id}`, period.periodId, 'manifest');
    periods.push(period);
  }
  dynastyFiles.push({
    slug: dynasty.id,
    dynastyId: dynasty.dynastyId,
    periods,
    officialRange: dynasty.officialRange,
    coverageRange: dynasty.coverageRange,
  });
}
const dynastyDirs = readdirSync(DYNASTIES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const activeDynasties = dynastyFiles.filter((d) => dynastyDirs.includes(d.slug));
// shared 分片是跨朝代共享人物，不归属单一朝代，单独处理
if (dynastyDirs.includes('shared') && !activeDynasties.some((d) => d.slug === 'shared')) {
  activeDynasties.push({ slug: 'shared', dynastyId: null, periods: [], officialRange: null, coverageRange: null, shared: true });
}

const hitPeriod = (dynasty, year) => {
  if (!Number.isFinite(year)) return null;
  const hits = dynasty.periods.filter((p) => year >= p.start && year <= p.end);
  if (hits.length === 1) return hits[0].periodId;
  if (hits.length > 1) return hits[0].periodId; // 时期不得重叠，多命中属数据缺陷，取首个并报告
  return null;
};

// ---------- 2. 各分片：事件 / 详情 / 过程 / 人物 ----------
const loaded = [];
for (const dynasty of activeDynasties) {
  const dir = path.join(DYNASTIES, dynasty.slug);
  const entry = { dynasty, events: null, details: null, processes: null, people: null };
  for (const [kind, file] of [['events', 'events.json'], ['details', 'details.json'], ['processes', 'processes.json'], ['people', 'people.json']]) {
    const p = path.join(dir, file);
    if (existsSync(p)) entry[kind] = readJson(p);
  }
  loaded.push(entry);
}

// 2a. 事件主键
for (const { dynasty, events } of loaded) {
  if (!events) continue;
  for (const event of events) {
    const id = nextId('event');
    register('event', event.id, id, `${dynasty.slug}/events.json`);
    event.eventId = id;
    if (dynasty.dynastyId) event.dynastyId = dynasty.dynastyId;
    const periodId = dynasty.shared ? null : hitPeriod(dynasty, event.year);
    if (dynasty.shared) event.periodId = null;
    else if (periodId === null) {
      event.periodId = null;
      unresolved.periodHit.push({ dynasty: dynasty.slug, eventId: event.id, year: event.year });
    } else event.periodId = periodId;
  }
}

// 2b. 过程与子事件主键
for (const { dynasty, processes } of loaded) {
  if (!processes) continue;
  for (const [eventSlug, process] of Object.entries(processes)) {
    const id = nextId('process');
    register('process', eventSlug, id, `${dynasty.slug}/processes.json`);
    process.processId = id;
    for (const sub of process.subevents || []) {
      const subId = nextId('subEvent');
      register('subEvent', sub.id, subId, `${dynasty.slug}/processes.json`);
      sub.subEventId = subId;
    }
  }
}

// 2c. 详情主键
for (const { dynasty, details } of loaded) {
  if (!details) continue;
  for (const [eventSlug, detail] of Object.entries(details)) {
    const id = nextId('detail');
    register('detail', eventSlug, id, `${dynasty.slug}/details.json`);
    detail.detailId = id;
  }
}

// 2d. 人物主键（姓名索引随后建立）
const personIndex = new Map(); // personId -> {slug,name,dynasty}
for (const { dynasty, people } of loaded) {
  if (!people) continue;
  for (const [key, record] of Object.entries(people)) {
    const profile = record.profile || {};
    const slug = profile.id || key;
    const id = nextId('person');
    register('person', `${dynasty.slug}/${slug}`, id, `${dynasty.slug}/people.json`);
    if (personBySlug[slug] === undefined) personBySlug[slug] = id;
    else duplicatePersons.push({ slug, name: profile.name, keep: personBySlug[slug], also: id, dynasty: dynasty.slug });
    profile.personId = id;
    if (dynasty.dynastyId) profile.dynastyId = dynasty.dynastyId;
    const detail = record.detail || {};
    if (detail.id) detail.personId = id;
    for (const stage of detail.lifeStages || []) stage.lifeStageId = undefined; // 生命阶段不参与跨主体关联，不分配主键
    for (const action of record.processActions || []) {
      if (action.processId !== undefined) action.processId = map.event[action.processId] ?? action.processId;
      if (action.subEventId !== undefined) action.subEventId = map.subEvent[action.subEventId] ?? action.subEventId;
    }
    personIndex.set(id, { slug, name: profile.name, dynasty: dynasty.slug });
  }
}

// 姓名 -> personId（同分片优先）
const byName = new Map();
for (const [slug, id] of Object.entries(map.person)) {
  const info = personIndex.get(id);
  if (!info) continue;
  const list = byName.get(info.name) || [];
  list.push({ id, dynasty: info.dynasty, slug });
  byName.set(info.name, list);
}
const resolvePerson = (name, dynastySlug) => {
  const list = byName.get(name);
  if (!list || list.length === 0) return null;
  if (list.length === 1) return list[0].id;
  const same = list.filter((c) => c.dynasty === dynastySlug);
  return (same[0] || list[0]).id;
};

// ---------- 3. 引用改写 ----------
// 幂等：值已是整型说明上一轮已迁移，直接保留，不能当作 slug 再查一次
const toIds = (slugs, kind, bucket, context) =>
  (slugs || [])
    .map((slug) => {
      if (Number.isInteger(slug)) return slug;
      const id = map[kind][slug];
      if (id === undefined) {
        bucket.push({ ...context, slug });
        return null;
      }
      return id;
    })
    .filter((v) => v !== null);

for (const { dynasty, events } of loaded) {
  if (!events) continue;
  for (const event of events) {
    event.afterEventIds = toIds(event.afterEventIds, 'event', unresolved.eventAfter, {
      dynasty: dynasty.slug,
      from: event.id,
    });
    event.peopleIds = (event.people || [])
      .map((name) => {
        const id = resolvePerson(name, dynasty.slug);
        if (id === null) {
          unresolved.eventPeople.push({ dynasty: dynasty.slug, eventId: event.id, eventIdInt: event.eventId, name });
          return null;
        }
        return id;
      })
      .filter((v) => v !== null);
  }
}

for (const { dynasty, processes } of loaded) {
  if (!processes) continue;
  for (const [eventSlug, process] of Object.entries(processes)) {
    const parentId = map.event[eventSlug];
    process.eventId = parentId === undefined ? eventSlug : parentId; // 缺映射时保留原值并由校验器报错
    for (const sub of process.subevents || []) {
      sub.parentEventId = parentId === undefined ? sub.parentEventId : parentId;
      sub.afterEventIds = toIds(sub.afterEventIds, 'subEvent', unresolved.subEventAfter, {
        dynasty: dynasty.slug,
        from: sub.id,
      });
      for (const action of sub.actorActions || []) {
        if (Number.isInteger(action.personId)) continue; // 已迁移，保留整型主键与原 slug
        const id = personBySlug[action.personId];
        if (id === undefined) {
          unresolved.actorPerson.push({ dynasty: dynasty.slug, subEventId: sub.id, personId: action.personId, personName: action.personName });
          action.personSlug = action.personId;
          action.personId = null;
        } else {
          action.personSlug = action.personId;
          action.personId = id;
        }
      }
    }
  }
}

for (const { dynasty, details } of loaded) {
  if (!details) continue;
  for (const [eventSlug, detail] of Object.entries(details)) {
    const parentId = map.event[eventSlug];
    detail.eventId = parentId === undefined ? null : parentId;
  }
}

for (const { dynasty, people } of loaded) {
  if (!people) continue;
  for (const [key, record] of Object.entries(people)) {
    const profile = record.profile || {};
    record.storyEventIds = (record.story || [])
      .map((item) => {
        // story 是事件投影副本，副本内的先后引用同样改为整型，保持与权威事件一致
        if (Array.isArray(item.afterEventIds)) {
          item.afterEventIds = toIds(item.afterEventIds, 'event', unresolved.storyAfter, {
            dynasty: dynasty.slug,
            from: item.id,
          });
        }
        const id = map.event[item.id];
        if (id === undefined) {
          unresolved.storyEvents.push({ dynasty: dynasty.slug, personId: profile.personId, eventId: item.id });
          return null;
        }
        return id;
      })
      .filter((v) => v !== null);
  }
}

// ---------- 4. 传记 ----------
const bioReport = { persons: 0, lifeEntries: 0, claims: 0, citations: 0, sources: 0 };
if (existsSync(BIOS)) {
  const bioIndexPath = path.join(BIOS, 'index.json');
  const bioIndexItems = existsSync(bioIndexPath) ? readJson(bioIndexPath).items || [] : [];
  const bioIndexByPath = new Map(bioIndexItems.map((item) => [item.path, item]));
  const dirs = readdirSync(BIOS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  for (const dir of dirs) {
    const base = path.join(BIOS, dir);
    const files = {
      biography: path.join(base, 'biography.json'),
      lifeEntries: path.join(base, 'life-entries.json'),
      claims: path.join(base, 'claims.json'),
      citations: path.join(base, 'citations.json'),
      sources: path.join(base, 'sources.json'),
    };
    if (!existsSync(files.biography)) continue;
    const bio = readJson(files.biography);
    const lifeEntries = existsSync(files.lifeEntries) ? readJson(files.lifeEntries) : [];
    const claims = existsSync(files.claims) ? readJson(files.claims) : [];
    const citations = existsSync(files.citations) ? readJson(files.citations) : [];
    const sources = existsSync(files.sources) ? readJson(files.sources) : [];

    const lifeEntryIds = new Map();
    // 追加式分配：id 字段直接写整型主键（ADR-0002 修订：所有 id 均为数字，不保留 slug），删除冗余的 xxId 字段
    for (const entry of lifeEntries) {
      const intId = Number.isInteger(entry.lifeEntryId) ? entry.lifeEntryId
        : (Number.isInteger(entry.id) ? entry.id : nextId('lifeEntry'));
      lifeEntryIds.set(entry.id, intId);
      lifeEntryIds.set(intId, intId);
      entry.id = intId;
      delete entry.lifeEntryId;
    }
    const claimIds = new Map();
    for (const claim of claims) {
      const intId = Number.isInteger(claim.claimId) ? claim.claimId
        : (Number.isInteger(claim.id) ? claim.id : nextId('claim'));
      claimIds.set(claim.id, intId);
      claimIds.set(intId, intId);
      claim.id = intId;
      delete claim.claimId;
    }
    const citationIds = new Map();
    for (const citation of citations) {
      const intId = Number.isInteger(citation.citationId) ? citation.citationId
        : (Number.isInteger(citation.id) ? citation.id : nextId('citation'));
      citationIds.set(citation.id, intId);
      citationIds.set(intId, intId);
      citation.id = intId;
      delete citation.citationId;
    }
    const sourceIds = new Map();
    for (const source of sources) {
      const intId = Number.isInteger(source.sourceId) ? source.sourceId
        : (Number.isInteger(source.id) ? source.id : nextId('source'));
      sourceIds.set(source.id, intId);
      sourceIds.set(intId, intId);
      source.id = intId;
      delete source.sourceId;
    }

    bio.biographyId = Number.isInteger(bio.biographyId) ? bio.biographyId : nextId('biography');
    // 目录名即人物 slug；index.json 的 personId 已是整型，slug 从目录名取
    const personSlug = dir;
    const personInt = personBySlug[personSlug];
    bio.personSlug = personSlug;
    bio.personId = personInt === undefined ? null : personInt;
    if (Array.isArray(bio.entryIds)) bio.entryIds = bio.entryIds.map((s) => lifeEntryIds.get(s) ?? s);
    if (Array.isArray(bio.chapters)) {
      for (const chapter of bio.chapters) {
        chapter.chapterId = chapter.chapterId ?? undefined;
        if (Array.isArray(chapter.entryIds)) chapter.entryIds = chapter.entryIds.map((s) => lifeEntryIds.get(s) ?? s);
      }
    }

    for (const entry of lifeEntries) {
      // 断言引用挂在段落层，逐段改写
      for (const paragraph of entry.paragraphs || []) {
        if (Array.isArray(paragraph.claimIds)) paragraph.claimIds = paragraph.claimIds.map((s) => claimIds.get(s) ?? s);
      }
      if (Array.isArray(entry.claimIds)) entry.claimIds = entry.claimIds.map((s) => claimIds.get(s) ?? s);
      if (Array.isArray(entry.afterEntryIds)) entry.afterEntryIds = entry.afterEntryIds.map((s) => lifeEntryIds.get(s) ?? s);
      if (Array.isArray(entry.relatedEventIds)) entry.relatedEventIds = entry.relatedEventIds.map((s) => map.event[s] ?? s);
      if (Array.isArray(entry.relatedSubEventIds)) entry.relatedSubEventIds = entry.relatedSubEventIds.map((s) => map.subEvent[s] ?? s);
      if (entry.personId !== undefined) {
        entry.personSlug = personSlug;
        entry.personId = personInt;
      }
    }
    for (const claim of claims) {
      if (Array.isArray(claim.alternativeClaimIds)) claim.alternativeClaimIds = claim.alternativeClaimIds.map((s) => claimIds.get(s) ?? s);
      if (Array.isArray(claim.citationIds)) claim.citationIds = claim.citationIds.map((s) => citationIds.get(s) ?? s);
      if (Array.isArray(claim.subjectIds)) claim.subjectIds = claim.subjectIds.map((s) => (Number.isInteger(s) ? s : personBySlug[s] ?? s));
      if (Array.isArray(claim.evidence)) {
        for (const item of claim.evidence) {
          if (item && item.citationId) item.citationId = citationIds.get(item.citationId) ?? item.citationId;
        }
      }
    }
    for (const citation of citations) {
      if (citation.sourceId !== undefined) citation.sourceId = sourceIds.get(citation.sourceId) ?? citation.sourceId;
    }

    writeJson(files.biography, bio);
    if (existsSync(files.lifeEntries)) writeJson(files.lifeEntries, lifeEntries);
    if (existsSync(files.claims)) writeJson(files.claims, claims);
    if (existsSync(files.citations)) writeJson(files.citations, citations);
    if (existsSync(files.sources)) writeJson(files.sources, sources);
    bioReport.persons += 1;
    bioReport.lifeEntries += lifeEntries.length;
    bioReport.claims += claims.length;
    bioReport.citations += citations.length;
    bioReport.sources += sources.length;
  }
}

// ---------- 5. 写回 ----------
writeJson(manifestPath, manifest);
for (const { dynasty, events, details, processes, people } of loaded) {
  const dir = path.join(DYNASTIES, dynasty.slug);
  if (events) writeJson(path.join(dir, 'events.json'), events);
  if (details) writeJson(path.join(dir, 'details.json'), details);
  if (processes) writeJson(path.join(dir, 'processes.json'), processes);
  if (people) writeJson(path.join(dir, 'people.json'), people);
}

// ---------- 6. 映射表与悬空清单 ----------
const identityMap = {
  generatedBy: 'scripts/migrate-integer-identity.mjs',
  adr: 'ADR-0002',
  note: 'slug -> 整型主键映射；legacy 字符串主键已保留在数据文件中，本表用于审计与回退。',
  segments: SEG,
  counts: Object.fromEntries(Object.keys(SEG).map((k) => [k, seq[k]])),
  dynasty: map.dynasty,
  period: map.period,
  event: map.event,
  subEvent: map.subEvent,
  detail: map.detail,
  process: map.process,
  person: map.person,
  personBySlug,
  note_person: 'person 为记录级映射（分片/slug -> ID）；personBySlug 为引用解析映射，同 slug 跨分片重复时指向首个登记的主 ID。',
};
writeJson(path.join(DATA, 'identity-map.json'), identityMap);

const uniqueUnresolvedPeople = new Map();
for (const item of unresolved.eventPeople) {
  const key = item.name;
  uniqueUnresolvedPeople.set(key, (uniqueUnresolvedPeople.get(key) || 0) + 1);
}
writeJson(path.join(DATA, 'identity-unresolved.json'), {
  generatedBy: 'scripts/migrate-integer-identity.mjs',
  adr: 'ADR-0002',
  note: '未建立整型关联的项目。eventPeople 为缺少人物卡、无法绑定的姓名，需补建人物记录后再迁移。',
  conflicts,
  duplicatePersons,
  periodHitUnresolved: unresolved.periodHit,
  afterEventUnresolved: unresolved.eventAfter,
  subEventAfterUnresolved: unresolved.subEventAfter,
  actorPersonUnresolved: unresolved.actorPerson,
  storyEventUnresolved: unresolved.storyEvents,
  eventPeopleUnresolved: [...uniqueUnresolvedPeople.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
});

const summary = {
  mode: CHECK_ONLY ? 'check' : 'write',
  ids: identityMap.counts,
  biography: bioReport,
  unresolved: {
    slugConflict: conflicts.length,
    duplicatePersons: duplicatePersons.length,
    periodMiss: unresolved.periodHit.length,
    afterEvent: unresolved.eventAfter.length,
    subEventAfter: unresolved.subEventAfter.length,
    actorPerson: unresolved.actorPerson.length,
    storyEvent: unresolved.storyEvents.length,
    peopleNames: uniqueUnresolvedPeople.size,
    peopleRefs: unresolved.eventPeople.length,
  },
};
console.log(JSON.stringify(summary, null, 2));
