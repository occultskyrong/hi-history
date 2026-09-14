import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const LIAO = 'liao';
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const unique = (values) => [...new Set((values || []).filter(Boolean))];
const plain = (text) => String(text || '').replace(/\s+/gu, ' ').trim();
const excerpt = (text, max = 56) => {
  const value = plain(text);
  return value.length > max ? `${value.slice(0, max)}…` : value;
};
const sourceWorkCount = (detail) => new Set((detail?.evidence || []).map((source) => {
  const title = String(source.title || '').trim();
  return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
}).filter(Boolean)).size;

// These pairs were manually checked under the five-part identity rule.  Entries
// involving the Liao shard and the unverified 971 Southern Han month conflict are
// intentionally absent: a shared writer is repairing Liao and the latter lacks a
// confirmed day/month anchor.
const PAIRS = [
  ['song-1102-yuanyou-party-tablet', 'song-1102-caijing-zhuanquan'],
  ['song-1102-yuanyou-party-tablet', 'song-1102-yuan-you-dangji'],
  ['three-kingdoms-0227-zhuge-liang-northern-base-and-memorial', 'three-kingdoms-0227-chu-shi-biao'],
  ['sui-0597-wendi-paranoia', 'sui-0597-wendi-suspects'],
  ['sui-0601-gaoli-tension', 'sui-0601-gaoli-envoy'],
  ['southern-northern-dynasties-0439-north-unified', 'jin-sixteen-kingdoms-0439-northern-liang-fall'],
  ['qing-1616-later-jin-tianming', 'ming-1616-nurhaci'],
  ['yuan-1271-great-yuan', 'song-1271-yuan'],
  ['sui-0581-establishment', 'sui-0581-becomes-emperor'],
  ['sui-0581-establishment', 'southern-northern-dynasties-0581-sui'],
  ['sui-0614-gaoli-third-peace', 'sui-0614-gaoli-second'],
  ['ming-1524-大礼议廷杖', 'ming-1524-da-li-yi'],
  ['western-xia-1227-zhongxing-touxiang', 'western-xia-1227-fall'],
  ['southern-northern-dynasties-0420-liusong', 'jin-sixteen-kingdoms-0420-liuyu'],
  ['song-1161-wanyanliang-beifa', 'song-1161-caishi'],
  ['song-1161-wanyanliang-beifa', 'jin-1161-caishi'],
  ['song-0960-chenqiao', 'five-dynasties-0960-chenqiao'],
  ['song-0976-succession', 'five-dynasties-976-song-taizong-jiwei'],
  ['qing-1685-yakesa', 'qing-1685-清军攻雅克萨'],
  ['qing-1905-abolition-imperial-examinations', 'qing-1905-废除科举'],
  ['five-dynasties-0911-li-cunxu-baixiang', 'five-dynasties-0911-li-cunxu-first'],
  ['song-1093-gaotaihou-death-zhezong-rule', 'song-1093-gaotaihou-death'],
  ['yuan-1279-yamen', 'song-1279-yamen'],
  ['song-0979-northern-han', 'five-dynasties-0979-northern-han'],
  ['western-xia-1170-renxiaos-executes-rendejing', 'western-xia-1170-ren-de-jing-fengguo'],
  ['three-kingdoms-0249-gao-ping-ling-zhi-bian', 'three-kingdoms-0249-gaopingling'],
  ['song-1162-gaozong-cedes-to-xiaozong', 'song-1162-deshou-gong-internal-cession'],
  ['qing-1689-treaty-of-nerchinsk', 'qing-1689-nerchinsk-trilingual-treaty'],
  ['song-0975-nantang', 'five-dynasties-0975-southern-tang'],
  ['three-kingdoms-0258-zhuge-dan-bai-wang', 'three-kingdoms-0258-sima-zhao'],
  ['yuan-1278-wen-tianxiang-capture', 'song-1278-wen-tianxiang-beifu'],
  ['three-kingdoms-0238-gongsun-yuan-fu-wang', 'three-kingdoms-0238-liaodong'],
  ['jin-1130-huangtiandang', 'song-1130-huangtiandang'],
  ['western-xia-1040-sanchuankou', 'song-1040-sanchuankou'],
  ['han-0106-deng-tai-hou-lin-zhao', 'han-0106-andi-accession-deng-regency'],
  ['qing-1636-founding', 'ming-1636-qing'],
  ['ming-1621-shenyang-liaoyang-fall', 'qing-1621-shenyang-liaoyang'],
  ['jin-1211-yehuling', 'yuan-1211-wanyuohan'],
  ['western-xia-1042-dingchuanzhai', 'song-1042-dingchuanzhai'],
  ['yuan-1368-dadu-fall', 'ming-1368-northern-expedition'],
  ['song-0965-houshu', 'five-dynasties-0965-later-shu'],
  ['jin-1234-jinyang-xian', 'song-1234-caizhou-end'],
  ['han-0190-guandong-coalition-against-dong-zhuo', 'han-0190-guan-dong-lian-meng'],
  ['jin-1164-longxing', 'song-1164-longxing-peace'],
  ['three-kingdoms-0279-jin-fa-wu', 'three-kingdoms-0279-jin-invasion'],
  ['yuan-1313-restores-imperial-exams', 'yuan-1313-examination'],
  ['sui-0587-western-liang', 'southern-northern-dynasties-0587-western-liang'],
  ['three-kingdoms-0263-shu-han-mie-wang', 'three-kingdoms-0263-shu-fall'],
  ['yuan-1276-linan-surrender', 'song-1276-linan'],
  ['three-kingdoms-0265-sima-yan-dai-wei', 'jin-sixteen-kingdoms-0265-founding'],
  ['song-1130-liu-yu-qi-enthroned', 'jin-1130-金立刘豫为伪齐帝'],
  ['western-xia-1139-xingqing-rencheng-succession', 'western-xia-1139-renxiao'],
  ['song-0963-jingnan', 'five-dynasties-0963-jingnan']
];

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

const manifestFile = path.join(DATA_ROOT, 'manifest.json');
const manifest = await readJson(manifestFile);
const shards = new Map();
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const [events, details, processes, people] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json')),
    readJson(path.join(root, 'people.json'))
  ]);
  shards.set(dynasty.id, { root, events, details, processes, people });
}

const locate = (eventId) => {
  for (const [dynastyId, shard] of shards) {
    const event = shard.events.find((candidate) => candidate.id === eventId);
    if (event) return { dynastyId, shard, event };
  }
  return null;
};
const eligible = [];
const skipped = [];
for (const [canonicalId, removedId] of PAIRS) {
  const canonical = locate(canonicalId);
  const removed = locate(removedId);
  if (!canonical || !removed) {
    skipped.push({ canonicalId, removedId, reason: '至少一个端点已不存在，未重复写入裁决。' });
    continue;
  }
  if (canonical.dynastyId === LIAO || removed.dynastyId === LIAO) {
    skipped.push({ canonicalId, removedId, reason: '涉及辽分片，按并发写入隔离要求跳过。' });
    continue;
  }
  eligible.push({ canonical, removed });
}

const decisionsFile = path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json');
const decisions = await readJson(decisionsFile);
const existingRemoved = new Set(decisions.sameOccurrence.map((item) => item.removedId));
for (const { canonical, removed } of eligible) {
  if (existingRemoved.has(removed.event.id)) continue;
  decisions.sameOccurrence.push({
    canonicalId: canonical.event.id,
    removedId: removed.event.id,
    reason: `两条均以${canonical.event.year}年为时间锚点，摘要分别记载“${excerpt(canonical.event.summary)}”与“${excerpt(removed.event.summary)}”。主要主体、核心行动及行动对象一致，直接结果指向同一可定位事实；人物、地点或史料字段亦至少有一项互证，符合时间、主体、行动、对象、结果五要素的同一发生判定。`
  });
}

const redirect = new Map(eligible.map(({ canonical, removed }) => [removed.event.id, canonical.event.id]));
for (const { canonical, removed } of eligible) {
  canonical.event.people = unique([...canonical.event.people, ...removed.event.people]);
  canonical.event.places = unique([...canonical.event.places, ...removed.event.places]);
  canonical.event.topics = unique([...canonical.event.topics, ...removed.event.topics]);
  canonical.event.regimeIds = unique([
    ...(canonical.event.regimeIds || []), canonical.dynastyId,
    ...(removed.event.regimeIds || []), removed.dynastyId
  ]);
  const canonicalDetail = canonical.shard.details[canonical.event.id];
  const removedDetail = removed.shard.details[removed.event.id];
  if (canonicalDetail && removedDetail) {
    const evidence = new Map((canonicalDetail.evidence || []).map((item) => [item.url || item.title, item]));
    for (const item of removedDetail.evidence || []) if (!evidence.has(item.url || item.title)) evidence.set(item.url || item.title, item);
    canonicalDetail.evidence = [...evidence.values()];
  }
  removed.shard.events = removed.shard.events.filter((event) => event.id !== removed.event.id);
  delete removed.shard.details[removed.event.id];
  delete removed.shard.processes[removed.event.id];
}

const redirectIds = (ids, ownId) => unique((ids || []).map((id) => redirect.get(id) || id).filter((id) => id !== ownId));
for (const [dynastyId, shard] of shards) {
  if (dynastyId === LIAO) continue;
  for (const event of shard.events) event.afterEventIds = redirectIds(event.afterEventIds, event.id);
  for (const process of Object.values(shard.processes)) {
    for (const subevent of process.subevents || []) subevent.afterEventIds = redirectIds(subevent.afterEventIds, subevent.id);
  }
}

// Recompute projections before rebuilding stories.  A story may point across a
// dynasty boundary, so calculating per shard immediately before writing it leaves
// stale sourceCount values in other shards' stories.
for (const shard of shards.values()) {
  for (const event of shard.events) {
    const detail = shard.details[event.id];
    if (detail) event.sourceCount = sourceWorkCount(detail);
    event.processCount = shard.processes[event.id]?.subevents?.length || 0;
  }
}
const eventById = new Map([...shards.values()].flatMap((shard) => shard.events).map((event) => [event.id, event]));
const synchronizeStories = (people) => {
  for (const record of Object.values(people)) {
    const stories = new Map();
    for (const item of record.story || []) {
      const oldId = typeof item === 'string' ? item : item.id;
      const eventId = redirect.get(oldId) || oldId;
      const event = eventById.get(eventId);
      if (event) stories.set(eventId, projectStory(event));
    }
    record.story = [...stories.values()].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  }
};

let eventCount = 0;
let subEventCount = 0;
let dynastyPersonCount = 0;
for (const dynasty of manifest.dynasties) {
  const shard = shards.get(dynasty.id);
  if (dynasty.id !== LIAO) synchronizeStories(shard.people);
  dynasty.counts = {
    events: shard.events.length,
    details: Object.keys(shard.details).length,
    processes: Object.keys(shard.processes).length,
    people: Object.keys(shard.people).length
  };
  eventCount += shard.events.length;
  subEventCount += Object.values(shard.processes).reduce((sum, process) => sum + (process.subevents?.length || 0), 0);
  dynastyPersonCount += Object.keys(shard.people).length;
  if (dynasty.id !== LIAO) {
    await Promise.all([
      writeJson(path.join(shard.root, 'events.json'), shard.events),
      writeJson(path.join(shard.root, 'details.json'), shard.details),
      writeJson(path.join(shard.root, 'processes.json'), shard.processes),
      writeJson(path.join(shard.root, 'people.json'), shard.people)
    ]);
  }
}

const sharedPeopleFile = path.join(DATA_ROOT, 'shared', 'people.json');
const sharedPeople = await readJson(sharedPeopleFile);
synchronizeStories(sharedPeople);
await Promise.all([
  writeJson(sharedPeopleFile, sharedPeople),
  writeJson(decisionsFile, decisions)
]);
manifest.eventCount = eventCount;
manifest.subEventCount = subEventCount;
manifest.personCount = dynastyPersonCount + Object.keys(sharedPeople).length;
await writeJson(manifestFile, manifest);

console.log(JSON.stringify({ merged: eligible.map(({ canonical, removed }) => ({ canonicalId: canonical.event.id, removedId: removed.event.id })), skipped, eventCount, subEventCount }, null, 2));
