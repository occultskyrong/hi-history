import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CURRENT_IDENTITY_POLICY_VERSION, CURRENT_IDENTITY_REVIEW_EPOCH, distinctRelationsDigest, identityFingerprint } from './event-identity-utils.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const VERSION = '0.67.0';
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
const pairKey = (leftId, rightId) => [leftId, rightId].sort().join('::');

const MERGES = [
  ['ming-1510-liu-jin-death', 'ming-1512-刘瑾被诛', '1512卡仅以“刘瑾被诛”概括正德五年伏诛，主体、地点、核心行动和直接结果均与1510卡相同；《明史》卷十六及《明史纪事本末》卷四十七均记正德五年刘瑾伏诛，1512为错年重复。'],
  ['zhou--790-xuanwang-jiangrong', 'zhou--780-xuanwang-qianmu', '两卡均记宣王伐姜氏之戎于千亩、王师大败、继而料民太原；人物、地点、行动和结果完全相同。保留已有年代争议说明的-790卡，删除-780错年重复。'],
  ['jin-1135-xizong-gaige', 'jin-1138-金熙宗开始汉化改革', '1135—1149卡与1138卡均记金熙宗参用汉官、设置尚书省枢密院体系、改定礼仪并保留女真旧制；后者是父范围内同一改革的重复切片，保留资料范围和来源更完整的1135卡。'],
  ['five-dynasties-0955-huainan', 'five-dynasties-957-zhou-huainan', '957卡所记后周取得淮南、南唐去帝号、州县接收均已由955—958过程的957阶段及后续接收阶段覆盖；两卡主体、战场、行动对象和结果相同，独立卡属于过程重复投影。'],
  ['zhou--636-jin-wengong-return', 'zhou--640-jin-wengong-rise', '两卡均记重耳结束流亡、在秦穆公支持下返晋即位并整顿内政；-640卡为错年简卡，保留带《史记·晋世家》与《左传》定位和年代争议的-636卡。'],
  ['western-xia-1041-haoshuichuan', 'song-1040-haoshuichuan', '两卡均记任福在好水川被西夏诱入伏击、宋军大败、陕西防务转入被动。1041卡的锚点与标题相符，保留为跨政权战事的唯一权威事件并并入宋分片的叙事与史料。'],
  ['sui-0617-wagang-luokou', 'sui-0616-wagang-detail', '616卡已经记载李密入瓦岗后取洛口仓、开仓赈济和势力壮大；617卡给出同一行动的合流、夺仓与称魏公顺序，616为将617行动提前的重复卡。'],
  ['song-1086-yuan-you', 'song-1085-yuan-you-geng-hua', '1085卡把神宗去世后的过渡与司马光入相、系统更易法令混作同年“元祐更化”；1086卡保留神宗去世为前提并以司马光入相后实际展开为核心，前者为错年重复概括。'],
  ['western-xia-1209-mongol-siege', 'western-xia-1210-mengke-ruxia', '两卡均记成吉思汗围中兴府、李安全求援无果和蒙古军撤围/议和；1210卡没有可区分的第二次行动证据，且正文为重复性概括，按同一1209—1210围城过程并入1209卡。'],
  ['western-xia-1048-liang-shi-zhuanzheng', 'western-xia-1049-谅祚出生与没藏氏专权延续', '两卡均记李元昊死后没藏氏与没藏讹庞控制幼主谅祚及西夏军政；1049卡把持续状态另立为“出生与专权延续”，未提供可区分的独立行动，合并至1048权力交接卡。'],
  ['song-0963-jingnan', 'five-dynasties-960-gao-jichong-jingnan', '两卡均记高继冲向宋纳土、宋廷接收荆南州县并将高继冲调离；960卡错误提前三年且使用占位卷次，保留有963年荆湖军政背景和可定位史料的宋分片卡。']
  ,['ming-1450-beijing-defense-aftermath', 'ming-1450-明朝赎回英宗', '两卡均记杨善赴瓦剌交涉、也先同意、朱祁镇经居庸关返京并入南宫；后者只是前者的窄写，合并为同一次返京。']
  ,['ming-1583-zhang-purge', 'ming-1583-张居正去世与抄家', '两卡均记万历帝追夺张居正官爵、抄家及改革清算；后者把已发生的死亡混入同一清算，未有独立直接结果。']
  ,['song-1194-shaoxi-inner-cession-ningzong', 'song-1194-shaoxi-neichan', '两卡均记孝宗丧礼危机、赵汝愚与韩侂胄请太后、嘉王即位；后者为前者的摘要式重复。']
  ,['tang-0757-guo-ziyi', 'tang-0757-recapture-changan', '两卡共同记录郭子仪、广平王与回纥援军收复长安；收复洛阳和还京是同一两京收复行动链的后续，窄卡无独立结果。']
  ,['song-1022-renzong-accession-liu-regency', 'song-1022-liu-hou-regency', '两卡共同记录真宗死、仁宗即位与刘太后临朝；后者将此一继统安排泛化为摄政时期，未另立可定位行动。']
  ,['three-kingdoms-0229-sun-quan-cheng-di', 'three-kingdoms-0229-wu', '两卡共同记录孙权在武昌称帝、立太子并与蜀复盟；后者只是概括并带出迁都后续。']
  ,['three-kingdoms-0223-baidi', 'three-kingdoms-0223-liu-bei-bai-di', '两卡共同记录刘备白帝托孤、去世、刘禅继位与诸葛亮辅政；托孤窄卡无独立结果。']
  ,['ming-1620-taichang', 'ming-1620-红丸案', '红丸案卡只抽取泰昌服红丸、死亡及争议，均已由泰昌即位与死亡卡完整叙述。']
  ,['jin-sixteen-kingdoms-0311-yongjia', 'jin-sixteen-kingdoms-0311-jin-huai-di-fu', '怀帝在洛阳陷落中出逃被俘，是永嘉城破同一行动链的窄写；现有资料未给出脱离城破的独立直接结果。']
  ,['tang-0835-sweet-dew-incident', 'tang-0835-wenzong-eunuch', '文宗受制于宦官是甘露之变失败的直接结局，窄卡没有另一个可定位行动。']
  ,['three-kingdoms-0251-wang-ling-rebellion', 'three-kingdoms-0251-wang-ling-zhi-luan', '两卡完整记载王凌谋立曹彪、司马懿进军、王凌投降服毒和曹彪死，属于同一次淮南起兵。']
  ,['liao-0979-youzhou-retreat-gaoliang', 'liao-0979-gaoliang', '两卡均为幽州围攻失败后高梁河追击和宋军撤退；保留行动顺序与结果更完整者。']
  ,['liao-0979-youzhou-retreat-gaoliang', 'song-0979-gaolianghe', '跨分片卡均为979幽州围攻、高梁河辽军反击和宋军南撤；宋卡是简写投影。']
  ,['yuan-1273-xiangyang-fall', 'song-1273-xiangyang-xian', '吕文焕出降、襄樊失守和江汉门户洞开是同一战役结果；宋卡是守臣视角的窄写。']
  ,['ming-1465-west-factory', 'ming-1465-xichang', '两卡均为成化十三年设西厂、汪直主事及厂卫扩张；1477卡年份正确，1465卡为错年重复。']
  ,['liao-0986-yongxi-northern-expedition', 'song-0979-qiguanzhizhan', '岐沟关战事属986雍熙北伐，979卡错误套入高梁河后的幽州攻防；保留含岐沟关阶段的986过程。']
  ,['song-0963-jingnan', 'five-dynasties-970-song-nanping-jinglue', '970卡将963借道荆南纳土与平湖南两张独立卡聚合且错年；保留荆南与湖南各自的963事件，删除错误聚合卡。']
  ,['liao-0986-yongxi-northern-expedition', 'song-0986-yongxi-campaign', '两卡均记986雍熙北伐三路推进、辽军在岐沟关等地反击和宋军全线撤退；保留含辽军应对与岐沟关阶段的过程记录。']
  ,['song-1038-xixia', 'song-1038-yuanhao-gaizhi', '两卡均记元昊改姓、服制、文字和官制的蕃汉改制及其服务于脱离宋辽羁縻；后者没有可脱离称帝建国的独立直接结果，保留含称帝、宋夏关系转折和可定位史料的卡。']
  ,['five-dynasties-0959-zhou-captures-yingmo', 'five-dynasties-959-zhou-beifa-cangxian', '两卡均记显德六年柴荣北伐、三关与瀛莫易手、欲进幽州而病还；后者是占位式全程摘要，保留有州城接收与还师边界的卡。']
  ,['han--121-huo-qubing-hexi', 'han--121-huo-qubing-ju-qi-lian', '两卡均记霍去病两次出陇西、河西击破休屠浑邪并接纳浑邪降众；保留同时说明战役、受降和郡县接管的完整卡。']
  ,['jin-1211-mongol-war', 'song-1211-mongol-jin', '跨分片两卡均记成吉思汗1211年攻金、野狐岭失利与金北方防线南移；宋卡只是南宋视角的简写，合并为金分片权威战事。']
  ,['qing-1855-pingti', 'qing-1855-太平军北伐', '两卡均记林凤祥、李开芳北伐入直隶并遭清军围歼；后者只写进军与围剿，未有独立直接结果。']
  ,['sui-0617-liyuan-jinyang', 'sui-0617-li-yuan-jinyang-detail', '两卡核心均为李渊在晋阳开义仓、诛王威高君雅并举兵；长安推进是该起兵的后续链条，保留能定位具体起兵动作与史料的完整卡。']
  ,['jin-1164-huainan-peace-negotiation', 'jin-1164-longxing', '两卡均记符离失利后宋金围绕称谓、岁币、边界换约并形成隆兴和议；后者为摘要式重复，保留含谈判过程和淮河防线结果的卡。']
  ,['qing-1735-qianlong', 'qing-1735-雍正帝去世', '两卡均记雍正帝去世、弘历即位及清廷转入乾隆时代；后者没有独立行动或结果，保留含改元与继统经过的乾隆即位卡。']
  ,['jin-sixteen-kingdoms-0290-si-ma-zhong-ji-wei', 'jin-sixteen-kingdoms-0290-wudi-death', '两卡均记司马炎崩、司马衷即位和杨骏依遗诏掌握中外军政；后者是同一继统的窄写，保留时间、地点与遗诏经过更完整的即位卡。']
];
const DISTINCT = [{
  leftId: 'liao-0936-sixteen-prefectures',
  rightId: 'liao-938-sixteen-prefecture',
  relation: 'same-process-stage',
  reason: '936卡记石敬瑭求援、契丹援立及割让约定，938卡记辽廷接收州县、户口与南京道官属。人物和燕云对象相同，但时间、核心行动及直接结果分别是援立/约定与行政接收，属于同一过程的不同阶段，保留两卡。'
}, {
  leftId: 'song-0963-jingnan',
  rightId: 'song-0963-hunan-wangzhou',
  relation: 'same-process-stage',
  reason: '宋军借道荆南并接收高继冲，与随后平定周保权、处置张文表分别针对荆南和湖南，虽同属963荆湖行动，直接对象和结果不同。'
}];

const manifestFile = path.join(DATA_ROOT, 'manifest.json');
const manifest = await readJson(manifestFile);
const decisionsFile = path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json');
const decisions = await readJson(decisionsFile);
const shards = new Map();
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const [events, details, processes, people] = await Promise.all(['events.json', 'details.json', 'processes.json', 'people.json']
    .map(async (file) => readJson(path.join(root, file))));
  shards.set(dynasty.id, { root, events, details, processes, people });
}
const locate = (id) => {
  for (const [dynastyId, shard] of shards) {
    const event = shard.events.find((item) => item.id === id);
    if (event) return { dynastyId, shard, event };
  }
  return null;
};
const redirect = new Map();
for (const [canonicalId, removedId, reason] of MERGES) {
  const canonical = locate(canonicalId);
  const removed = locate(removedId);
  if (!canonical) throw new Error(`缺少本轮权威事件：${canonicalId}`);
  // The script is deliberately repeatable: a prior interrupted run may have
  // written the canonical side and deleted the duplicate before later checks.
  if (!removed) {
    redirect.set(removedId, canonicalId);
    continue;
  }
  canonical.event.people = unique([...canonical.event.people, ...removed.event.people]);
  canonical.event.places = unique([...canonical.event.places, ...removed.event.places]);
  canonical.event.topics = unique([...canonical.event.topics, ...removed.event.topics]);
  if (canonical.dynastyId !== removed.dynastyId) canonical.event.regimeIds = unique([...(canonical.event.regimeIds || []), canonical.dynastyId, removed.dynastyId]);
  const detail = canonical.shard.details[canonicalId];
  const removedDetail = removed.shard.details[removedId];
  if (detail && removedDetail) {
    const evidence = new Map((detail.evidence || []).map((item) => [item.url, item]));
    for (const item of removedDetail.evidence || []) if (!evidence.has(item.url)) evidence.set(item.url, item);
    detail.evidence = [...evidence.values()];
  }
  canonical.event.sourceCount = sourceWorkCount(canonical.shard.details[canonicalId]);
  redirect.set(removedId, canonicalId);
  removed.shard.events = removed.shard.events.filter((event) => event.id !== removedId);
  delete removed.shard.details[removedId];
  delete removed.shard.processes[removedId];
  if (!decisions.sameOccurrence.some((item) => item.canonicalId === canonicalId && item.removedId === removedId)) {
    decisions.sameOccurrence.push({ canonicalId, removedId, reason });
  }
}

// A retained-relation decision cannot survive when either endpoint has just
// been established as a duplicate.  Keeping it would turn a removed ID into a
// false schema/identity reference and would silently mask the earlier bad
// stage classification.
decisions.distinctRelations = decisions.distinctRelations.filter((item) => !redirect.has(item.leftId) && !redirect.has(item.rightId));
// A later canonical may itself be consolidated into a fuller card.  Preserve
// the older removed-ID audit trail, but retarget its canonical endpoint so no
// same-occurrence record points to an event deleted by this migration.
for (const decision of decisions.sameOccurrence) {
  decision.canonicalId = redirect.get(decision.canonicalId) || decision.canonicalId;
}

// Preserve the fuller Song narration of the correctly dated 1041 battle, and
// the concrete 1138 reform steps under the broader canonical reform record.
const haoshuichuan = locate('western-xia-1041-haoshuichuan');
haoshuichuan.shard.details[haoshuichuan.event.id].chronology = [
  { marker: '1041年', title: '好水川之战', text: '任福率军追击西夏军，在好水川遭伏击，宋军大败，任福战死。' },
  { marker: '1041年后', title: '陕西边防转入被动', text: '宋军损失惨重后，陕西边防转入更谨慎的防御与补给安排。' }
];
const xizong = locate('jin-1135-xizong-gaige');
xizong.shard.details[xizong.event.id].chronology = [
  { marker: '1138年·官制', title: '参用汉官分掌政务', text: '金熙宗在位期间，金廷参用汉官，按尚书省、枢密院等机构分掌政务。' },
  { marker: '1138年·礼制', title: '朝会服色和册礼改定', text: '朝廷改定朝会、服色和册礼，官员任用与文书格式逐渐采用中原制度。' },
  { marker: '1138年后', title: '女真旧制与新制并行', text: '上京、燕京等地的中央官署按新制运行，女真旧制继续用于宗室和军队管理。' }
];

const daoguangDeath = locate('qing-1845-道光帝去世');
if (daoguangDeath) {
  daoguangDeath.event.year = 1850;
  daoguangDeath.event.date = '1850年';
  daoguangDeath.event.temporal = {
    start: { year: 1850, month: null, day: null, leapMonth: null },
    end: null,
    calendar: 'unknown',
    precision: 'year',
    certainty: 'confirmed'
  };
  daoguangDeath.event.title = '道光帝去世与咸丰帝即位';
  daoguangDeath.event.summary = '1850年，道光帝去世，皇四子奕詝继位，是为咸丰帝；清廷在内忧外患加剧之际完成皇位交接。';
  daoguangDeath.shard.details[daoguangDeath.event.id].chronology = [
    { marker: '1850年2月', title: '道光帝去世', text: '道光帝在圆明园去世，朝廷启动遗诏与继统程序。' },
    { marker: '1850年2月', title: '奕詝继位为咸丰帝', text: '皇四子奕詝奉遗诏即皇帝位，清廷在继统后处理内政与边患。' }
  ];
}
const tongzhi = locate('qing-1862-同治帝即位');
if (tongzhi) {
  tongzhi.event.title = '同治改元与两宫太后垂帘';
  tongzhi.event.summary = '咸丰帝1861年去世后，同治帝继位；1862年改元同治，两宫太后垂帘听政。';
  tongzhi.shard.details[tongzhi.event.id].chronology = [
    { marker: '1861年', title: '同治帝继位', text: '咸丰帝去世后，载淳继位为同治帝。' },
    { marker: '1862年', title: '改元同治并垂帘', text: '清廷改元同治，两宫太后以垂帘方式参与朝政。' }
  ];
}

for (const shard of shards.values()) {
  for (const event of shard.events) event.afterEventIds = unique((event.afterEventIds || []).map((id) => redirect.get(id) || id).filter((id) => id !== event.id));
  for (const process of Object.values(shard.processes)) for (const subevent of process.subevents || []) {
    subevent.afterEventIds = unique((subevent.afterEventIds || []).map((id) => redirect.get(id) || id).filter((id) => id !== subevent.id));
  }
}
const eventById = new Map([...shards.values()].flatMap((shard) => shard.events).map((event) => [event.id, event]));
const synchronizeStories = (people) => {
  for (const person of Object.values(people)) {
    const story = new Map();
    for (const item of person.story || []) {
      const id = redirect.get(typeof item === 'string' ? item : item.id) || (typeof item === 'string' ? item : item.id);
      const event = eventById.get(id);
      if (event) story.set(id, projectStory(event));
    }
    person.story = [...story.values()].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  }
};

for (const item of DISTINCT) {
  const left = locate(item.leftId)?.event;
  const right = locate(item.rightId)?.event;
  if (!left || !right) throw new Error(`缺少保留关系端点：${item.leftId} / ${item.rightId}`);
  const key = pairKey(item.leftId, item.rightId);
  const existing = decisions.distinctRelations.find((entry) => pairKey(entry.leftId, entry.rightId) === key);
  const decision = { ...item, leftFingerprint: identityFingerprint(left), rightFingerprint: identityFingerprint(right) };
  if (existing) Object.assign(existing, decision);
  else decisions.distinctRelations.push(decision);
}

const sharedPeopleFile = path.join(DATA_ROOT, 'shared', 'people.json');
const sharedPeople = await readJson(sharedPeopleFile);
let eventCount = 0;
let subEventCount = 0;
let personCount = Object.keys(sharedPeople).length;
for (const dynasty of manifest.dynasties) {
  const shard = shards.get(dynasty.id);
  synchronizeStories(shard.people);
  for (const event of shard.events) event.sourceCount = sourceWorkCount(shard.details[event.id]);
  dynasty.counts = { events: shard.events.length, details: Object.keys(shard.details).length, processes: Object.keys(shard.processes).length, people: Object.keys(shard.people).length };
  eventCount += shard.events.length;
  subEventCount += Object.values(shard.processes).reduce((sum, process) => sum + (process.subevents || []).length, 0);
  personCount += Object.keys(shard.people).length;
  await Promise.all(['events.json', 'details.json', 'processes.json', 'people.json'].map((file) => writeJson(path.join(shard.root, file), shard[{ 'events.json': 'events', 'details.json': 'details', 'processes.json': 'processes', 'people.json': 'people' }[file]])));
}
synchronizeStories(sharedPeople);
await writeJson(sharedPeopleFile, sharedPeople);
const identityEvent = (id) => {
  const located = locate(id);
  if (!located) throw new Error(`保留关系引用的事件不存在：${id}`);
  return { ...located.event, detail: located.shard.details[id], process: located.shard.processes[id] };
};
const actionAndResult = (event) => {
  const chronology = event.process?.subevents || event.detail?.chronology || [];
  const first = chronology[0]?.title || event.title;
  const last = chronology.at(-1)?.title || event.title;
  return { action: first.replace(/[。；，].*$/u, ''), result: last.replace(/[。；，].*$/u, '') };
};
const reviewEvidenceFor = (event) => {
  const steps = event.process?.subevents || event.detail?.chronology || [];
  const first = steps[0]?.title || event.title;
  const last = steps.at(-1)?.title || event.title;
  const range = event.temporal || {};
  const start = range.start?.year ?? event.year;
  const end = range.end?.year ?? start;
  return {
    time: `${start}:${end}`,
    actors: [...new Set(event.people || [])],
    coreAction: first,
    objectOrPlace: [...new Set(event.places || [])],
    directResult: last,
    sourceRefs: [...new Set((event.detail?.evidence || []).map((source) => source.title).filter(Boolean))]
  };
};
for (const decision of decisions.distinctRelations) {
  const left = identityEvent(decision.leftId);
  const right = identityEvent(decision.rightId);
  // Replace the old generated prose, which merely repeated both summaries,
  // with an auditable five-factor conclusion built from the retained cards'
  // actual opening action and terminal result.
  if (/核心行动\/对象\/结果记录|两条来源字段/u.test(decision.reason)) {
    const a = actionAndResult(left);
    const b = actionAndResult(right);
    const conclusion = decision.relation === 'same-process-stage'
      ? '行动在同一过程内前后可定位，保留为不同阶段。'
      : decision.relation === 'causal-neighbor'
        ? '前后存在因果，但不是同一发生。'
        : '行动对象或直接结果不同，保留为不同发生。';
    decision.reason = `左卡“${left.title}”：行动为${a.action}，结果为${a.result}；右卡“${right.title}”：行动为${b.action}，结果为${b.result}；${conclusion}`;
  }
  decision.leftFingerprint = identityFingerprint(left);
  decision.rightFingerprint = identityFingerprint(right);
  decision.policyVersion = CURRENT_IDENTITY_POLICY_VERSION;
  decision.reviewEpoch = CURRENT_IDENTITY_REVIEW_EPOCH;
  decision.reviewEvidence = { time: {}, actors: {}, coreAction: {}, objectOrPlace: {}, directResult: {}, sourceRefs: {} };
  for (const [side, event] of Object.entries({ left, right })) {
    const evidence = reviewEvidenceFor(event);
    for (const [key, value] of Object.entries(evidence)) decision.reviewEvidence[key][side] = value;
  }
}
manifest.version = VERSION;
manifest.eventCount = eventCount;
manifest.subEventCount = subEventCount;
manifest.personCount = personCount;
await Promise.all([writeJson(manifestFile, manifest), writeJson(decisionsFile, decisions)]);
await writeJson(path.join(SITE_ROOT, 'scripts', 'event-identity-review-epochs.json'), {
  currentEpoch: CURRENT_IDENTITY_REVIEW_EPOCH,
  epochs: [{
    id: CURRENT_IDENTITY_REVIEW_EPOCH,
    reviewedAtVersion: VERSION,
    relationCount: decisions.distinctRelations.length,
    relationDigest: distinctRelationsDigest(decisions.distinctRelations),
    trigger: 'round7-reaudit: stale-policy-proof and five-factor evidence binding',
    scope: 'all distinctRelations'
  }]
});
const packageFile = path.join(SITE_ROOT, 'package.json');
const packageJson = await readJson(packageFile);
packageJson.version = VERSION;
await writeJson(packageFile, packageJson);
const indexFile = path.join(SITE_ROOT, 'index.html');
await writeFile(indexFile, (await readFile(indexFile, 'utf8')).replace(/<span class="version" id="version">[^<]+<\/span>/u, `<span class="version" id="version">${VERSION}</span>`));
console.log(JSON.stringify({ version: VERSION, merged: MERGES.map(([, removedId]) => removedId), eventCount, subEventCount }, null, 2));
