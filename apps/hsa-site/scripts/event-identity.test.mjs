import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { tmpdir } from 'node:os';
import {
  compareEventIdentity,
  CURRENT_IDENTITY_POLICY_VERSION,
  CURRENT_IDENTITY_REVIEW_EPOCH,
  distinctDecisionMatches,
  distinctRelationsDigest,
  identityFingerprint,
  identityGrams,
  identityTextSimilarity,
  normalizeIdentityText
} from './event-identity-utils.mjs';

const SCRIPT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(SCRIPT_ROOT, '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

assert.equal(normalizeIdentityText(' 官渡之战！'), '官渡', '身份规范化必须去标点并移除事件名通用后缀');
assert.deepEqual([...identityGrams('官渡战争')], ['官渡'], '短事件名必须使用二字片段');
assert.equal(identityTextSimilarity('官渡之战', '官渡战争'), 1, '同一短事件名的不同通用后缀必须完全匹配');
const identityFixture = (year, title) => ({
  year,
  title,
  summary: '曹操与袁绍军队在官渡交战，曹操军取得胜利。',
  people: ['曹操', '袁绍'],
  places: ['官渡'],
  temporal: { start: { year }, end: null },
  detail: { evidence: [{ title: '《资治通鉴》·汉纪', url: 'https://example.test/source' }], chronology: [] }
});
assert.equal(compareEventIdentity(identityFixture(200, '官渡之战'), identityFixture(203, '官渡战争')).candidate, true, '相差二至五年的高重合记录必须召回错年候选');
const longGapLeft = identityFixture(-828, '共和行政结束与宣王继位');
longGapLeft.summary = '厉王死于彘，共和行政结束，宣王继位。';
longGapLeft.people = ['周宣王'];
longGapLeft.places = ['彘', '镐京'];
const longGapRight = identityFixture(-820, '宣王即位共和行政结束');
longGapRight.summary = '厉王死于彘，共和行政结束，宣王即位。';
longGapRight.people = ['周宣王'];
longGapRight.places = ['镐京', '彘'];
assert.equal(compareEventIdentity(longGapLeft, longGapRight).candidate, true, '相差六至十五年的强五要素重合记录必须召回错年候选');
const revivalLeft = identityFixture(-810, '宣王中兴与诸侯来朝');
revivalLeft.summary = '宣王在位期间整顿内政，征伐戎狄，诸侯重新来朝，史称宣王中兴。';
revivalLeft.people = ['周宣王'];
revivalLeft.places = ['镐京'];
const revivalRight = identityFixture(-800, '宣王中兴诸侯来朝');
revivalRight.summary = '宣王修政，诸侯复宗周，宣王中兴。';
revivalRight.people = ['周宣王'];
revivalRight.places = ['镐京'];
const birthday70 = identityFixture(1780, '乾隆帝七旬万寿');
birthday70.summary = '乾隆帝七旬万寿庆典；班禅入觐；清朝达到鼎盛。';
birthday70.people = ['乾隆帝'];
birthday70.places = ['北京', '热河'];
const birthday80 = identityFixture(1790, '乾隆帝八旬万寿');
birthday80.summary = '乾隆帝八旬万寿庆典；再次举办千叟宴；清朝由盛转衰的前夜。';
birthday80.people = ['乾隆帝'];
birthday80.places = ['北京'];
const longRangeFixturePairs = [
  ['宣王继位错年卡', longGapLeft, longGapRight],
  ['宣王中兴错年卡', revivalLeft, revivalRight],
  ['乾隆寿典不同批次', birthday70, birthday80]
];
assert.deepEqual(
  longRangeFixturePairs.filter(([, left, right]) => compareEventIdentity(left, right).candidate).map(([label]) => label),
  ['宣王继位错年卡', '宣王中兴错年卡', '乾隆寿典不同批次'],
  '远距强召回必须覆盖两组错年重复和一组待人工区分的相似庆典'
);
const longGapDistinctLeft = identityFixture(1770, '乾隆帝南巡');
longGapDistinctLeft.summary = '乾隆帝巡视江南河工与地方政务。';
longGapDistinctLeft.people = ['乾隆帝'];
longGapDistinctLeft.places = ['北京', '江南'];
const longGapDistinctRight = identityFixture(1780, '乾隆帝编纂四库全书');
longGapDistinctRight.summary = '乾隆帝命馆臣校勘并编纂四库全书。';
longGapDistinctRight.people = ['乾隆帝'];
longGapDistinctRight.places = ['北京'];
assert.equal(compareEventIdentity(longGapDistinctLeft, longGapDistinctRight).candidate, false, '相差六至十五年但核心行动不同的记录不得误报');
const qing1889 = identityFixture(1889, '光绪亲政');
qing1889.summary = '光绪帝亲政，慈禧太后归政后仍保有实权。';
qing1889.people = ['光绪帝', '慈禧太后'];
qing1889.places = ['北京'];
const qing1890 = identityFixture(1890, '光绪帝亲政');
qing1890.summary = '光绪帝开始亲政，慈禧太后归政，但实权仍在慈禧手中。';
qing1890.people = ['光绪帝', '慈禧太后'];
qing1890.places = ['北京'];
assert.equal(compareEventIdentity(qing1889, qing1890).candidate, true, '相邻年、同主体地点和同一亲政结果必须召回错年重复');
const songPeace = identityFixture(1044, '宋夏庆历和议');
songPeace.summary = '李元昊接受宋朝册封，宋廷给与岁赐并恢复边贸。';
songPeace.people = ['李元昊', '范仲淹'];
songPeace.places = ['庆州'];
const xiaPeace = identityFixture(1044, '庆历和议');
xiaPeace.summary = '宋夏议和，李元昊接受册封，岁赐和边贸恢复。';
xiaPeace.people = ['李元昊'];
xiaPeace.places = ['兴庆府'];
assert.equal(compareEventIdentity(songPeace, xiaPeace).candidate, true, '跨分片同年同一和议必须召回');
const songYongle = identityFixture(1081, '永乐城陷落');
songYongle.summary = '徐禧筑永乐城后遭西夏围攻，城破而死。';
songYongle.people = ['徐禧'];
songYongle.places = ['永乐城', '米脂'];
const xiaYongle = identityFixture(1082, '永乐城之战');
xiaYongle.summary = '西夏围攻永乐城并破城，徐禧战死。';
xiaYongle.people = ['徐禧', '李舜举'];
xiaYongle.places = ['永乐城', '米脂'];
assert.equal(compareEventIdentity(songYongle, xiaYongle).candidate, true, '相邻年永乐城同一战事必须召回');
const adjacentStageLeft = identityFixture(200, '攻占甲城');
adjacentStageLeft.summary = '甲军攻占甲城，守军撤离。';
const adjacentStageRight = identityFixture(201, '整顿甲城');
adjacentStageRight.summary = '甲军在甲城恢复户籍和仓储秩序。';
assert.equal(compareEventIdentity(adjacentStageLeft, adjacentStageRight).candidate, false, '相邻年同主体地点但核心行动不同的阶段不得误报');
const wideNarrative = identityFixture(500, '甲城围城与接收');
wideNarrative.summary = '甲军围攻甲城，守军投降，甲军接收城门和府库。';
wideNarrative.detail.chronology = [{ title: '围城', text: '甲军围攻甲城，守军投降，甲军接收城门和府库。' }];
const narrowNarrative = identityFixture(500, '甲城守军投降');
narrowNarrative.summary = '甲军围攻甲城，守军投降，甲军接收城门和府库。';
assert.equal(compareEventIdentity(wideNarrative, narrowNarrative).candidate, true, '宽叙述与同一行动窄卡必须经 containment 召回');
const processWide = { ...wideNarrative, process: { subevents: [{ title: '甲城受降', narrative: '甲军围攻甲城，守军投降，甲军接收城门和府库。' }] } };
assert.equal(compareEventIdentity(processWide, narrowNarrative).candidate, true, '过程子事件与顶层同一行动卡必须召回');
const independentStage = identityFixture(500, '甲城户籍整顿');
independentStage.summary = '甲军在甲城恢复户籍、仓储和税籍。';
independentStage.people = ['乙官'];
independentStage.detail.evidence = [{ title: '《甲城户籍簿》', url: 'https://example.test/registry' }];
assert.equal(compareEventIdentity(processWide, independentStage).candidate, false, '大过程与独立行政阶段不得因同地点误报');
const decisions = await readJson(path.join(SCRIPT_ROOT, 'event-identity-decisions.json'));
const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
const events = [];
const details = new Map();
const processes = new Map();

for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.slug);
  const [shardEvents, shardDetails, shardProcesses] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json'))
  ]);
  for (const event of shardEvents) {
    events.push({ ...event, detail: shardDetails[event.id], process: shardProcesses[event.id] });
    details.set(event.eventSlug, shardDetails[event.id]);
    if (shardProcesses[event.id]) processes.set(event.eventSlug, shardProcesses[event.id]);
  }
}

const eventById = new Map(events.map((event) => [event.eventSlug, event]));
assert.equal(eventById.size, events.length, '事件 ID 必须全站唯一');
const actualBirthday70 = eventById.get('qing-1780-乾隆帝七旬万寿');
const actualBirthday80 = eventById.get('qing-1790-乾隆帝八旬万寿');
assert.equal(compareEventIdentity(actualBirthday70, actualBirthday80).candidate, true, '乾隆七旬与八旬万寿实际数据必须进入远距人工复核');
assert.ok(
  decisions.distinctRelations.some((decision) => decision.leftId === actualBirthday70.eventSlug
    && decision.rightId === actualBirthday80.eventSlug
    && decision.relation === 'different-occurrence'
    && distinctDecisionMatches(decision, actualBirthday70, actualBirthday80)),
  '乾隆七旬与八旬万寿必须以当前双方指纹登记为不同庆典'
);
for (const decision of decisions.sameOccurrence) {
  assert.ok(eventById.has(decision.canonicalId), `权威事件不存在：${decision.canonicalId}`);
  assert.ok(!eventById.has(decision.removedId), `重复事件仍存在：${decision.removedId}`);
  assert.ok(decision.reason.length >= 30, `同一事件裁决缺少可复核理由：${decision.removedId}`);
}
for (const [canonicalId, removedId] of [
  ['liao-947-liao-rule-china', 'liao-0947-north-retreat'],
  ['song-1206-kaixi', 'jin-1206-南宋开禧北伐'],
  ['qing-1717-zunghar-tibet', 'qing-1717-准噶尔入藏'],
  ['ming-1552-wokou-peak', 'ming-1552-倭患加剧'],
  ['jin-1234-jinyang-xian', 'jin-1234-caizhou'],
  ['ming-1395-hongwu-death', 'ming-1398-jianwen'],
  ['three-kingdoms-0272-xi-ling-zhi-zhan', 'three-kingdoms-0272-xiling'],
  ['three-kingdoms-0219-liu-bei-han-zhong', 'three-kingdoms-0221-liu-bei-han-zhong-wang'],
  ['zhou--828-gonghe-ends', 'zhou--820-xuanwang-accession'],
  ['zhou--810-xuanwang-rule', 'zhou--800-xuanwang-revival'],
  ['ming-1510-liu-jin-death', 'ming-1512-刘瑾被诛'],
  ['zhou--790-xuanwang-jiangrong', 'zhou--780-xuanwang-qianmu'],
  ['jin-1135-xizong-gaige', 'jin-1138-金熙宗开始汉化改革'],
  ['five-dynasties-0955-huainan', 'five-dynasties-957-zhou-huainan'],
  ['zhou--636-jin-wengong-return', 'zhou--640-jin-wengong-rise'],
  ['western-xia-1041-haoshuichuan', 'song-1040-haoshuichuan'],
  ['sui-0617-wagang-luokou', 'sui-0616-wagang-detail'],
  ['song-1086-yuan-you', 'song-1085-yuan-you-geng-hua'],
  ['western-xia-1209-mongol-siege', 'western-xia-1210-mengke-ruxia'],
  ['western-xia-1048-liang-shi-zhuanzheng', 'western-xia-1049-谅祚出生与没藏氏专权延续'],
  ['song-0963-jingnan', 'five-dynasties-960-gao-jichong-jingnan']
  ,['ming-1450-beijing-defense-aftermath', 'ming-1450-明朝赎回英宗']
  ,['ming-1583-zhang-purge', 'ming-1583-张居正去世与抄家']
  ,['song-1194-shaoxi-inner-cession-ningzong', 'song-1194-shaoxi-neichan']
  ,['tang-0757-guo-ziyi', 'tang-0757-recapture-changan']
  ,['song-1022-renzong-accession-liu-regency', 'song-1022-liu-hou-regency']
  ,['three-kingdoms-0229-sun-quan-cheng-di', 'three-kingdoms-0229-wu']
  ,['three-kingdoms-0223-baidi', 'three-kingdoms-0223-liu-bei-bai-di']
  ,['ming-1620-taichang', 'ming-1620-红丸案']
  ,['jin-sixteen-kingdoms-0311-yongjia', 'jin-sixteen-kingdoms-0311-jin-huai-di-fu']
  ,['tang-0835-sweet-dew-incident', 'tang-0835-wenzong-eunuch']
  ,['three-kingdoms-0251-wang-ling-rebellion', 'three-kingdoms-0251-wang-ling-zhi-luan']
  ,['liao-0979-youzhou-retreat-gaoliang', 'liao-0979-gaoliang']
  ,['liao-0979-youzhou-retreat-gaoliang', 'song-0979-gaolianghe']
  ,['yuan-1273-xiangyang-fall', 'song-1273-xiangyang-xian']
  ,['ming-1465-west-factory', 'ming-1465-xichang']
  ,['liao-0986-yongxi-northern-expedition', 'song-0979-qiguanzhizhan']
  ,['song-0963-jingnan', 'five-dynasties-970-song-nanping-jinglue']
  ,['qing-1697-galdan-death', 'qing-1697-康熙帝亲征噶尔丹']
  ,['qin--206-liubang-guanzhong', 'qin--206-qin-ends']
  ,['three-kingdoms-0260-cao-mao-zhi-si', 'three-kingdoms-0260-caomao']
  ,['three-kingdoms-0264-zhong-hui-zhi-luan', 'three-kingdoms-0264-zhonghui']
  ,['liao-1042-fubi-northern-mission', 'liao-1042-yelu-xingzong-zengbi']
]) {
  assert.ok(
    decisions.sameOccurrence.some((decision) => decision.canonicalId === canonicalId && decision.removedId === removedId),
    `缺少已确认重复事件裁决：${removedId}`
  );
}
assert.ok(eventById.has('qing-1850-daoguang-death-xianfeng-accession'), '道光帝去世事件必须使用1850年锚点 ID');
assert.ok(!eventById.has('qing-1845-道光帝去世'), '1845错年 ID 不得残留');
const qingPeople = await readJson(path.join(DATA_ROOT, 'qing', 'people.json'));
for (const name of ['道光帝', '咸丰帝']) {
  const person = Object.values(qingPeople).find((record) => record.profile?.name === name);
  assert.ok(person, `缺少人物页：${name}`);
  assert.ok(
    person.story?.some((item) => item.id === eventById.get('qing-1850-daoguang-death-xianfeng-accession')?.id),
    `${name}人物页缺少1850年皇位交接事件投影`
  );
}
const yanYun936 = eventById.get('liao-0936-sixteen-prefectures');
const yanYun938 = eventById.get('liao-938-sixteen-prefecture');
assert.ok(
  decisions.distinctRelations.some((decision) => decision.leftId === yanYun936.eventSlug
    && decision.rightId === yanYun938.eventSlug
    && decision.relation === 'same-process-stage'
    && distinctDecisionMatches(decision, yanYun936, yanYun938)),
  '燕云的援立约定与行政接收必须以当前指纹登记为不同阶段'
);
for (const decision of decisions.distinctRelations) {
  assert.ok(eventById.has(decision.leftId), `阶段事件不存在：${decision.leftId}`);
  assert.ok(eventById.has(decision.rightId), `阶段事件不存在：${decision.rightId}`);
  assert.ok(
    ['same-process-stage', 'causal-neighbor', 'different-occurrence'].includes(decision.relation),
    `保留关系类型无效：${decision.relation}`
  );
  assert.ok(decision.reason.length >= 30, `阶段保留裁决缺少可复核理由：${decision.leftId}`);
  assert.match(decision.leftFingerprint, /^[a-f0-9]{64}$/u, `左侧裁决缺少身份指纹：${decision.leftId}`);
  assert.match(decision.rightFingerprint, /^[a-f0-9]{64}$/u, `右侧裁决缺少身份指纹：${decision.rightId}`);
  const left = eventById.get(decision.leftId);
  const right = eventById.get(decision.rightId);
  assert.equal(distinctDecisionMatches(decision, left, right), true, `当前裁决指纹不匹配：${decision.leftId}`);
  assert.equal(decision.leftFingerprint, identityFingerprint(left), `左侧指纹必须由当前内容计算：${decision.leftId}`);
  const changed = { ...left, summary: `${left.summary} 内容变化` };
  assert.equal(distinctDecisionMatches(decision, changed, right), false, `身份内容变化后必须重新召回：${decision.leftId}`);
  const stalePolicy = { ...decision, policyVersion: `${CURRENT_IDENTITY_POLICY_VERSION}-stale` };
  assert.equal(distinctDecisionMatches(stalePolicy, left, right), false, `旧策略版本不得继续隐藏候选：${decision.leftId}`);
  const staleEpoch = { ...decision, reviewEpoch: `${CURRENT_IDENTITY_REVIEW_EPOCH}-stale` };
  assert.equal(distinctDecisionMatches(staleEpoch, left, right), false, `旧复审 epoch 不得继续隐藏候选：${decision.leftId}`);
  const blankReason = { ...decision, reason: ' ' };
  assert.equal(distinctDecisionMatches(blankReason, left, right), false, `空白复审理由不得继续隐藏候选：${decision.leftId}`);
  assert.ok(decision.reviewEvidence && typeof decision.reviewEvidence === 'object', `保留裁决缺少结构化五要素证据：${decision.leftId}`);
  const forgedEvidence = structuredClone(decision);
  forgedEvidence.reviewEvidence.sourceRefs.left = ['伪造来源'];
  assert.equal(distinctDecisionMatches(forgedEvidence, left, right), false, `伪造来源不得继续隐藏候选：${decision.leftId}`);
}

const report = JSON.parse(execFileSync(
  process.execPath,
  [path.join(SCRIPT_ROOT, 'audit-event-identity.mjs'), '--all'],
  { encoding: 'utf8' }
));
assert.equal(report.eventCount, manifest.eventCount, '身份扫描事件数必须与清单一致');
assert.equal(report.staleRelationCount, 0, '当前裁决不得遗留 stale backlog');

// Candidate backlog is a hard failure even when the review registry itself is
// internally current.  The fixture removes only the known 1780/1790 distinct
// decision and adjusts the copied epoch count, so staleRelationCount stays 0.
const candidateDir = await mkdtemp(path.join(tmpdir(), 'hsa-identity-candidate-'));
try {
  const fixtureDecisions = structuredClone(decisions);
  fixtureDecisions.distinctRelations = fixtureDecisions.distinctRelations.filter((decision) => !(
    decision.leftId === actualBirthday70.eventSlug && decision.rightId === actualBirthday80.eventSlug
  ));
  const fixtureRegistry = {
    currentEpoch: CURRENT_IDENTITY_REVIEW_EPOCH,
    epochs: [{
      id: CURRENT_IDENTITY_REVIEW_EPOCH,
      reviewedAtVersion: manifest.version,
      relationCount: fixtureDecisions.distinctRelations.length,
      relationDigest: distinctRelationsDigest(fixtureDecisions.distinctRelations),
      trigger: 'candidate-failure-fixture',
      scope: 'all distinctRelations'
    }]
  };
  const fixtureDecisionFile = path.join(candidateDir, 'decisions.json');
  const fixtureRegistryFile = path.join(candidateDir, 'epochs.json');
  await writeFile(fixtureDecisionFile, `${JSON.stringify(fixtureDecisions)}\n`);
  await writeFile(fixtureRegistryFile, `${JSON.stringify(fixtureRegistry)}\n`);
  let failed;
  try {
    execFileSync(process.execPath, [path.join(SCRIPT_ROOT, 'audit-event-identity.mjs'), '--all'], {
      encoding: 'utf8',
      env: { ...process.env, EVENT_IDENTITY_DECISIONS_FILE: fixtureDecisionFile, EVENT_IDENTITY_REVIEW_REGISTRY_FILE: fixtureRegistryFile }
    });
  } catch (error) { failed = error; }
  assert.ok(failed?.status !== 0, '合成未裁决 candidate 必须让身份审计非零退出');
  const fixtureReport = JSON.parse(failed.stdout);
  assert.ok(fixtureReport.candidateCount >= 1, '合成 fixture 必须产生候选');
  assert.equal(fixtureReport.staleRelationCount, 0, '合成 fixture 不应依赖 stale 失败');
} finally {
  await rm(candidateDir, { recursive: true, force: true });
}

// The epoch record binds the actual relation set, not just its cardinality.
// A stale or substituted digest must fail independently of candidate recall.
const registryDir = await mkdtemp(path.join(tmpdir(), 'hsa-identity-registry-'));
try {
  const registryFile = path.join(registryDir, 'epochs.json');
  await writeFile(registryFile, `${JSON.stringify({
    currentEpoch: CURRENT_IDENTITY_REVIEW_EPOCH,
    epochs: [{
      id: CURRENT_IDENTITY_REVIEW_EPOCH,
      reviewedAtVersion: manifest.version,
      relationCount: decisions.distinctRelations.length,
      relationDigest: '0'.repeat(64),
      trigger: 'stale-registry-fixture',
      scope: 'all distinctRelations'
    }]
  })}\n`);
  let failed;
  try {
    execFileSync(process.execPath, [path.join(SCRIPT_ROOT, 'audit-event-identity.mjs'), '--all'], {
      encoding: 'utf8',
      env: { ...process.env, EVENT_IDENTITY_REVIEW_REGISTRY_FILE: registryFile }
    });
  } catch (error) { failed = error; }
  assert.ok(failed?.status !== 0, '关系集合登记失效必须让身份审计非零退出');
  const fixtureReport = JSON.parse(failed.stdout);
  assert.equal(fixtureReport.candidateCount, 0, '登记失效 fixture 不应依赖新候选');
  assert.ok(fixtureReport.staleRelationCount >= 1, '关系集合登记失效必须进入 stale backlog');
} finally {
  await rm(registryDir, { recursive: true, force: true });
}
assert.equal(report.candidateCount, 0, '仍有未裁决的重复候选');

const repairedIds = new Set([
  ...decisions.sameOccurrence.map((decision) => decision.canonicalId),
  ...decisions.distinctRelations.flatMap((decision) => [decision.leftId, decision.rightId])
]);
const normalize = (text) => String(text ?? '').normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');
const sourceWorkCount = (detail) => new Set((detail?.evidence || []).map((source) => {
  const title = String(source.title || '').trim();
  return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
}).filter(Boolean)).size;
for (const eventId of repairedIds) {
  const event = eventById.get(eventId);
  const detail = details.get(eventId);
  assert.ok(event, `修复事件不存在：${eventId}`);
  assert.ok(detail, `${eventId}: 事件详情不存在`);
  assert.equal(event.sourceCount, sourceWorkCount(detail), `${eventId}: sourceCount 必须等于独立史料作品数`);
  assert.ok(event.sourceCount >= 1, `${eventId}: 至少需要一部已核实史料作品`);
}

const wuyue = processes.get('five-dynasties-0978-wuyue');
assert.ok(wuyue, '钱俶纳土过程事件必须保留');
for (const subevent of wuyue.subevents) {
  assert.ok(normalize(subevent.narrative).length >= 180, `${subevent.id}: 子事件正文少于 180 字`);
}

console.log(`event identity: PASS (${decisions.sameOccurrence.length} merged, ${decisions.distinctRelations.length} staged relation retained)`);
