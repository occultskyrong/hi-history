import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CURRENT_IDENTITY_POLICY_VERSION, identityFingerprint } from './event-identity-utils.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
// A historical migration must never downgrade a newer local snapshot when
// replayed after later identity rounds.
const VERSION = JSON.parse(await readFile(path.join(SITE_ROOT, 'package.json'), 'utf8')).version;
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const unique = (values) => [...new Set((values || []).filter(Boolean))];
const sourceWorkCount = (detail) => new Set((detail?.evidence || []).map((source) => {
  const title = String(source.title || '').trim();
  return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
}).filter(Boolean)).size;
const projectStory = (event) => {
  const value = {
    id: event.id, year: event.year, date: event.date, temporal: event.temporal,
    afterEventIds: event.afterEventIds, title: event.title, summary: event.summary,
    people: event.people, places: event.places, topics: event.topics,
    sourceCount: event.sourceCount, major: event.major, kind: event.kind
  };
  if (event.kind === 'process') value.processCount = event.processCount;
  if (event.regimeIds) value.regimeIds = event.regimeIds;
  return value;
};

const MERGES = [
  ['qing-1697-galdan-death', 'qing-1697-康熙帝亲征噶尔丹', '两卡均记康熙帝第三次亲征、噶尔丹败死及清军控制漠北，时间、主体、核心行动、对象和直接结果相同；保留史料与过程较完整的噶尔丹败死卡。'],
  ['qin--206-liubang-guanzhong', 'qin--206-qin-ends', '两卡均记刘邦入关、子婴在轵道奉玺投降、刘邦进入咸阳和秦廷终结；后者是同一受降过程的窄写。'],
  ['three-kingdoms-0260-cao-mao-zhi-si', 'three-kingdoms-0260-caomao', '两卡均记曹髦出宫讨司马昭、成济刺杀曹髦及曹奂继位，属于同一次宫廷政变。'],
  ['three-kingdoms-0264-zhong-hui-zhi-luan', 'three-kingdoms-0264-zhonghui', '两卡均记钟会与姜维在成都谋反、扣押将领、军中兵变以及钟会和姜维被杀，属于同一次钟会之乱。'],
  ['liao-1042-fubi-northern-mission', 'liao-1042-yelu-xingzong-zengbi', '两卡均记辽兴宗借宋夏战事要求增币、富弼北使交涉和宋辽议定增加银绢，属于同一次庆历增币谈判。']
];

const RENAMES = new Map([
  ['qing-1845-道光帝去世', 'qing-1850-daoguang-death-xianfeng-accession']
]);

const manifestFile = path.join(DATA_ROOT, 'manifest.json');
const decisionsFile = path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json');
const manifest = await readJson(manifestFile);
const decisions = await readJson(decisionsFile);
const shards = new Map();
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const [events, details, processes, people] = await Promise.all(
    ['events.json', 'details.json', 'processes.json', 'people.json'].map((file) => readJson(path.join(root, file)))
  );
  shards.set(dynasty.id, { root, events, details, processes, people });
}

const locate = (id) => {
  for (const [dynastyId, shard] of shards) {
    const event = shard.events.find((item) => item.id === id);
    if (event) return { dynastyId, shard, event };
  }
  return null;
};

for (const [oldId, newId] of RENAMES) {
  const located = locate(oldId);
  if (!located) {
    if (!locate(newId)) throw new Error(`缺少待重命名事件：${oldId}`);
    continue;
  }
  if (locate(newId)) throw new Error(`目标事件 ID 已存在：${newId}`);
  located.event.id = newId;
  if (located.shard.details[oldId]) {
    located.shard.details[newId] = { ...located.shard.details[oldId], id: newId };
    delete located.shard.details[oldId];
  }
  if (located.shard.processes[oldId]) {
    located.shard.processes[newId] = { ...located.shard.processes[oldId], eventId: newId };
    delete located.shard.processes[oldId];
  }
}

const mergeRedirect = new Map(MERGES.map(([canonicalId, removedId]) => [removedId, canonicalId]));
const redirect = new Map([...mergeRedirect, ...RENAMES]);
for (const decision of decisions.sameOccurrence) {
  decision.canonicalId = redirect.get(decision.canonicalId) || decision.canonicalId;
  // removedId 是审计历史，不能把刚删除的 ID 重写成 canonicalId；只有
  // 单纯的 ID 纠正才需要同步旧 removedId。
  decision.removedId = RENAMES.get(decision.removedId) || decision.removedId;
}
decisions.sameOccurrence = decisions.sameOccurrence.filter((decision) => decision.canonicalId !== decision.removedId);

for (const [canonicalId, removedId, reason] of MERGES) {
  const canonical = locate(canonicalId);
  const removed = locate(removedId);
  if (!canonical) throw new Error(`缺少本轮权威事件：${canonicalId}`);
  if (removed) {
    canonical.event.people = unique([...canonical.event.people, ...removed.event.people]);
    canonical.event.places = unique([...canonical.event.places, ...removed.event.places]);
    canonical.event.topics = unique([...canonical.event.topics, ...removed.event.topics]);
    canonical.event.major = Boolean(canonical.event.major || removed.event.major);
    if (canonical.dynastyId !== removed.dynastyId) {
      canonical.event.regimeIds = unique([...(canonical.event.regimeIds || []), canonical.dynastyId, removed.dynastyId]);
    }
    if (canonical.event.impactScore && removed.event.impactScore) {
      for (const field of ['primaryRelation', 'evidence']) {
        if (canonical.event.impactScore[field] == null && removed.event.impactScore[field] != null) {
          canonical.event.impactScore[field] = removed.event.impactScore[field];
        }
      }
    }
    const detail = canonical.shard.details[canonicalId];
    const removedDetail = removed.shard.details[removedId];
    if (detail && removedDetail) {
      const evidence = new Map((detail.evidence || []).map((item) => [item.url, item]));
      for (const item of removedDetail.evidence || []) if (!evidence.has(item.url)) evidence.set(item.url, item);
      detail.evidence = [...evidence.values()];
    }
    removed.shard.events = removed.shard.events.filter((event) => event.id !== removedId);
    delete removed.shard.details[removedId];
    delete removed.shard.processes[removedId];
  }
  if (!decisions.sameOccurrence.some((item) => item.canonicalId === canonicalId && item.removedId === removedId)) {
    decisions.sameOccurrence.push({ canonicalId, removedId, reason });
  }
}

// 旧的“不同阶段”裁决不能继续隐藏已经确认属于同一发生的端点。
decisions.distinctRelations = decisions.distinctRelations.filter((item) => !MERGES.some(([, removedId]) => item.leftId === removedId || item.rightId === removedId));

for (const shard of shards.values()) {
  for (const event of shard.events) {
    event.afterEventIds = unique((event.afterEventIds || []).map((id) => redirect.get(id) || id).filter((id) => id !== event.id));
  }
  for (const process of Object.values(shard.processes)) {
    for (const subevent of process.subevents || []) {
      subevent.parentEventId = redirect.get(subevent.parentEventId) || subevent.parentEventId;
      subevent.afterEventIds = unique((subevent.afterEventIds || []).map((id) => redirect.get(id) || id).filter((id) => id !== subevent.id));
    }
  }
}

const eventById = new Map([...shards.values()].flatMap((shard) => shard.events).map((event) => [event.id, event]));
const synchronizeStories = (people) => {
  for (const person of Object.values(people)) {
    const story = new Map();
    for (const item of person.story || []) {
      const oldId = typeof item === 'string' ? item : item.id;
      const id = redirect.get(oldId) || oldId;
      const event = eventById.get(id);
      if (event) story.set(id, projectStory(event));
    }
    person.story = [...story.values()].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  }
};
const attachRenamedEventStories = (people) => {
  for (const person of Object.values(people)) {
    const name = person.profile?.name;
    if (!name) continue;
    for (const eventId of RENAMES.values()) {
      const event = eventById.get(eventId);
      if (!event?.people?.includes(name)) continue;
      person.story ||= [];
      if (!person.story.some((item) => (typeof item === 'string' ? item : item.id) === eventId)) {
        person.story.push(projectStory(event));
      }
    }
  }
};

const sharedPeopleFile = path.join(DATA_ROOT, 'shared', 'people.json');
const sharedPeople = await readJson(sharedPeopleFile);
let eventCount = 0;
let subEventCount = 0;
let personCount = Object.keys(sharedPeople).length;
for (const dynasty of manifest.dynasties) {
  const shard = shards.get(dynasty.id);
  for (const event of shard.events) event.sourceCount = sourceWorkCount(shard.details[event.id]);
  // 先完成权威事件派生字段，再投影人物 story；顺序相反会把旧
  // sourceCount 写进人物页，造成“未同步权威事件”的结构错误。
  attachRenamedEventStories(shard.people);
  synchronizeStories(shard.people);
  dynasty.counts = {
    events: shard.events.length,
    details: Object.keys(shard.details).length,
    processes: Object.keys(shard.processes).length,
    people: Object.keys(shard.people).length
  };
  eventCount += shard.events.length;
  subEventCount += Object.values(shard.processes).reduce((sum, process) => sum + (process.subevents || []).length, 0);
  personCount += Object.keys(shard.people).length;
  await Promise.all([
    writeJson(path.join(shard.root, 'events.json'), shard.events),
    writeJson(path.join(shard.root, 'details.json'), shard.details),
    writeJson(path.join(shard.root, 'processes.json'), shard.processes),
    writeJson(path.join(shard.root, 'people.json'), shard.people)
  ]);
}
attachRenamedEventStories(sharedPeople);
synchronizeStories(sharedPeople);
await writeJson(sharedPeopleFile, sharedPeople);

for (const decision of decisions.distinctRelations) {
  decision.leftId = redirect.get(decision.leftId) || decision.leftId;
  decision.rightId = redirect.get(decision.rightId) || decision.rightId;
  const left = locate(decision.leftId);
  const right = locate(decision.rightId);
  if (!left || !right) throw new Error(`保留关系引用不存在：${decision.leftId} / ${decision.rightId}`);
  decision.leftFingerprint = identityFingerprint({ ...left.event, detail: left.shard.details[decision.leftId], process: left.shard.processes[decision.leftId] });
  decision.rightFingerprint = identityFingerprint({ ...right.event, detail: right.shard.details[decision.rightId], process: right.shard.processes[decision.rightId] });
  decision.policyVersion = CURRENT_IDENTITY_POLICY_VERSION;
}

manifest.version = VERSION;
manifest.eventCount = eventCount;
manifest.subEventCount = subEventCount;
manifest.personCount = personCount;
await Promise.all([writeJson(manifestFile, manifest), writeJson(decisionsFile, decisions)]);

const packageFile = path.join(SITE_ROOT, 'package.json');
const packageJson = await readJson(packageFile);
packageJson.version = VERSION;
await writeJson(packageFile, packageJson);
const indexFile = path.join(SITE_ROOT, 'index.html');
await writeFile(indexFile, (await readFile(indexFile, 'utf8')).replace(/<span class="version" id="version">[^<]+<\/span>/u, `<span class="version" id="version">${VERSION}</span>`));

console.log(JSON.stringify({
  version: VERSION,
  merged: MERGES.map(([, removedId]) => removedId),
  renamed: Object.fromEntries(RENAMES),
  eventCount,
  subEventCount
}, null, 2));
