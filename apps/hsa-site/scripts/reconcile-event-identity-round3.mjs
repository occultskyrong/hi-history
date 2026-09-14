import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const DECISIONS_FILE = path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json');
const REVIEW_FILE = '/private/tmp/hsa-identity-round3-decisions.json';
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const unique = (values) => [...new Set((values || []).filter(Boolean))];
const pairKey = (leftId, rightId) => [leftId, rightId].sort().join('::');
const sourceWorkCount = (detail) => new Set((detail?.evidence || []).map((source) => {
  const title = String(source.title || '').trim();
  return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
}).filter(Boolean)).size;
const projectStory = (event) => {
  const story = {
    id: event.id,
    year: event.year,
    date: event.date,
    temporal: event.temporal,
    afterEventIds: event.afterEventIds,
    title: event.title,
    summary: event.summary,
    people: event.people,
    places: event.places,
    topics: event.topics,
    sourceCount: event.sourceCount,
    major: event.major,
    kind: event.kind
  };
  if (event.kind === 'process') story.processCount = event.processCount;
  if (event.regimeIds) story.regimeIds = event.regimeIds;
  return story;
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

const decisions = await readJson(DECISIONS_FILE);
const reviewed = await readJson(REVIEW_FILE);
const existingDistinct = new Set((decisions.distinctRelations || []).map((item) => pairKey(item.leftId, item.rightId)));
for (const item of reviewed) {
  if (item.relation === 'same-occurrence') continue;
  if (!locate(item.leftId) || !locate(item.rightId)) continue;
  const key = pairKey(item.leftId, item.rightId);
  if (existingDistinct.has(key)) continue;
  decisions.distinctRelations.push(item);
  existingDistinct.add(key);
}

const requiredDistinct = [
  { leftId: 'sui-0617-changan', rightId: 'sui-0617-liyuan-jinyang', relation: 'same-process-stage', reason: '前条记李渊军进入长安并拥立杨侑，后条记其从晋阳起兵向长安推进；时间相连但行动地点和直接结果不同，属于同一进军过程的不同阶段。' },
  { leftId: 'jin-sixteen-kingdoms-0290-wudi-death', rightId: 'jin-sixteen-kingdoms-0290-yang-jun-zhuan-quan', relation: 'causal-neighbor', reason: '晋武帝去世造成权力交接，杨骏凭外戚和辅政身份控制朝廷是随后发生的政治行动；主体、行动对象和直接结果不同，保留为因果相邻事件。' },
  { leftId: 'qing-1705-康熙帝第五次南巡', rightId: 'qing-1710-康熙帝第六次南巡', relation: 'different-occurrence', reason: '两条分别记录1705年第五次和1710年第六次南巡，年份、行程和随行安排均不同；同一皇帝重复巡幸不是同一次发生。' },
  { leftId: 'five-dynasties-0907-ma-yin-chu', rightId: 'five-dynasties-0907-wang-shenzhi-min', relation: 'different-occurrence', reason: '马殷受封楚王与王审知受封闽王虽同在907年并出自后梁册封，受封主体、所辖地域和形成的政权均不同。' },
  { leftId: 'five-dynasties-0907-gao-ji-xing-jingnan', rightId: 'five-dynasties-0907-ma-yin-chu', relation: 'different-occurrence', reason: '高季兴获授荆南军镇与马殷受封楚王分别作用于荆南和湖南，受命主体、管辖对象及直接形成的政治格局不同。' },
  { leftId: 'five-dynasties-0959-shizong-death', rightId: 'five-dynasties-0959-zhou-captures-yingmo', relation: 'causal-neighbor', reason: '周世宗北伐夺取瀛莫发生在前，病重返京去世及幼主即位发生在后；军事攻城和皇位继承的核心行动与结果不同。' },
  { leftId: 'five-dynasties-0907-gao-ji-xing-jingnan', rightId: 'five-dynasties-0907-wang-shenzhi-min', relation: 'different-occurrence', reason: '高季兴受命经营荆南与王审知受封闽王分别发生在荆州和福建，主体、对象、地域及直接结果均不是同一发生。' },
  { leftId: 'tang-0622-liu-heita-end', rightId: 'tang-0622-liu-heita-second', relation: 'same-process-stage', reason: '刘黑闼借突厥兵再次进入河北是第二次起兵的开端，李建成平定河北并处死刘黑闼是其收束；直接结果不同。' },
  { leftId: 'yuan-1312-元仁宗整顿吏治', rightId: 'yuan-1316-元仁宗整顿驿站', relation: 'different-occurrence', reason: '两条分别记录1312年官吏考核整顿与1316年驿站制度整顿，规范对象、施行政令和直接结果均不同。' },
  { leftId: 'three-kingdoms-0200-guan-yu-jiang-cao', rightId: 'three-kingdoms-0200-liu-bei-yuan-shao', relation: 'same-process-stage', reason: '两条同属刘备在徐州败于曹操后的分散过程，但一条是关羽留在下邳后归曹，另一条是刘备北投袁绍，主体行动和去向不同。' },
  { leftId: 'jin-sixteen-kingdoms-0280-tai-kang-zhi-zhi', rightId: 'jin-sixteen-kingdoms-0280-unification', relation: 'causal-neighbor', reason: '灭吴统一是280年的军事与政权接收事件，太康年间治理是统一后展开的制度和社会过程；行动对象及直接结果不同。' },
  { leftId: 'tang-0621-dou-jiande', rightId: 'tang-0621-hulao', relation: 'same-process-stage', reason: '窦建德西援洛阳、李世民转守虎牢是会战前的调动，虎牢之战及窦建德被俘是随后决战结果，属于同一战役的不同阶段。' },
  { leftId: 'qing-1623-后金迁都辽阳', rightId: 'qing-1625-后金迁都沈阳', relation: 'different-occurrence', reason: '后金先迁辽阳、后迁沈阳，发生年份和迁入城址不同；两次迁都均有独立命令和城市接收结果，不能合并。' },
  { leftId: 'tang-0622-liu-heita-end', rightId: 'tang-0622-mingshui', relation: 'same-process-stage', reason: '洺水战败使刘黑闼逃往突厥，李建成随后追讨并完成平定；一条是战场败退，一条是最终被捕处死，结果不同。' },
  { leftId: 'tang-0622-liu-heita-second', rightId: 'tang-0622-mingshui', relation: 'same-process-stage', reason: '刘黑闼借突厥兵重入河北是复起，洺水败走是该轮战争中的会战结果；起兵与败退是前后两个可独立定位阶段。' },
  { leftId: 'zhou--1043-wang-death', rightId: 'zhou--1043-zhougong-regency', relation: 'causal-neighbor', reason: '周武王去世造成成王幼年继位，周公随后摄政；君主死亡与辅政安排的主体行动、对象和直接结果不同。' },
  { leftId: 'qin--206-liubang-guanzhong', rightId: 'qin--206-xiangyu-enfeoffment', relation: 'same-process-stage', reason: '刘邦先入关接受子婴投降，项羽随后进入关中并分封诸侯；两次入关由不同主体完成，行动对象与直接结果不同。' },
  { leftId: 'ming-1659-永历帝入缅甸', rightId: 'qing-1659-yunnan', relation: 'causal-neighbor', reason: '清军攻入云南迫使永历帝离开云南进入缅甸，前者是军事占领，后者是流亡转移；两者有因果关系但不是同一行动。' },
  { leftId: 'qing-1612-努尔哈赤征乌拉部', rightId: 'qing-1614-努尔哈赤征叶赫部', relation: 'different-occurrence', reason: '两条分别以乌拉部和叶赫部为作战对象，发生年份、进军地点、对手及战后控制结果不同，只是同一扩张过程中的不同战争。' },
  { leftId: 'five-dynasties-0908-jin-succession', rightId: 'five-dynasties-0913-li-cunxu-rise', relation: 'causal-neighbor', reason: '908年李克用去世后李存勖继承晋王是权位交接，913年消灭刘守光势力是后续扩张；时间、行动对象和直接结果不同。' },
  { leftId: 'yuan-1368-dadu-fall', rightId: 'yuan-1368-northern-yuan-shangdu', relation: 'same-process-stage', reason: '明军进入大都与元顺帝由大都北撤上都是同一政权撤退过程的相邻阶段，但前者结果是大都易手，后者是元廷在上都续存。' },
  { leftId: 'jin-1120-shangjing', rightId: 'jin-1122-zhongjing', relation: 'different-occurrence', reason: '1120年金军攻取辽上京与1122年攻取中京是对不同都城实施的两次战役，年份、攻城地点及守军处置均不同。' },
  { leftId: 'jin-sixteen-kingdoms-0306-si-ma-yue-zhuan-quan', rightId: 'jin-sixteen-kingdoms-0311-si-ma-yue-zu', relation: 'causal-neighbor', reason: '司马越在306年控制朝政与311年去世分别是掌权和权力终止事件，时间、核心行动及直接政治结果不同。' },
  { leftId: 'sui-0582-embassy-to-tujue', rightId: 'sui-0587-yulin-tuyuhun-first', relation: 'different-occurrence', reason: '前条处理隋与突厥使节和册封关系，后条处理榆林方向与吐谷浑的军事事务；对象政权、地点和直接结果均不同。' },
  { leftId: 'qing-1715-准噶尔侵哈密', rightId: 'qing-1717-zunghar-tibet', relation: 'different-occurrence', reason: '1715年准噶尔军侵扰哈密与1717年策凌敦多布率军进入西藏是不同方向、不同目标的两次军事行动，地点和直接结果均不同。' }
];
for (const item of requiredDistinct) {
  if (!locate(item.leftId) || !locate(item.rightId)) continue;
  const key = pairKey(item.leftId, item.rightId);
  if (existingDistinct.has(key)) continue;
  decisions.distinctRelations.push(item);
  existingDistinct.add(key);
}

const requiredMerges = [
  {
    canonicalId: 'liao-0926-balhae',
    removedId: 'tang-0926-balhae-sanguk',
    reason: '两条均记926年耶律阿保机攻取扶余、围忽汗城并使大諲譔降服；时间、主体、行动对象和直接结果一致，保留辽分片记录。'
  },
  {
    canonicalId: 'five-dynasties-0971-southern-han',
    removedId: 'song-0971-nanhan',
    reason: '两条均记开宝四年二月宋军攻入广州、南汉主刘鋹出降；宋分片十一月锚点与《宋史》卷二及卷四百八十一不符，校正后合并至五代十国分片。'
  },
  {
    canonicalId: 'liao-1125-fall',
    removedId: 'jin-1125-liao-fall',
    reason: '两条均记1125年金军俘获辽天祚帝、辽朝残余政权终结；时间、主体、对象和直接结果一致，保留过程更完整的辽分片记录。'
  },
  {
    canonicalId: 'liao-947-liao-rule-china',
    removedId: 'liao-0947-north-retreat',
    reason: '两条均记947年辽军占据开封后因征发和州镇离叛而北撤，且都以耶律德光离开开封为直接结果；合并为一条统治、离叛与北撤的连续事件。'
  },
  {
    canonicalId: 'song-1206-kaixi',
    removedId: 'jin-1206-南宋开禧北伐',
    reason: '两条均记1206年韩侂胄主持宋军分路攻金、金军反击及宋廷转向议和；时间、主体、作战对象和直接结果完全一致，保留宋分片记录。'
  },
  {
    canonicalId: 'qing-1717-zunghar-tibet',
    removedId: 'qing-1717-准噶尔入藏',
    reason: '两条均记1717年策凌敦多布率准噶尔军进入西藏、杀拉藏汗及清廷随后筹备出兵；核心行动、对象和直接结果一致。'
  },
  {
    canonicalId: 'ming-1552-wokou-peak',
    removedId: 'ming-1552-倭患加剧',
    reason: '两条均以1552年东南沿海倭患扩大和明廷加强海防为核心，没有可独立定位的不同战斗或诏令；时间、行动对象和直接结果一致。'
  },
  {
    canonicalId: 'jin-1234-jinyang-xian',
    removedId: 'jin-1234-caizhou',
    reason: '两条均记1234年蒙宋联军攻入蔡州、金哀宗传位后自尽、完颜承麟战死及金朝灭亡；保留日期和过程更完整的记录。'
  },
  {
    canonicalId: 'ming-1395-hongwu-death',
    removedId: 'ming-1398-jianwen',
    reason: '两条均记洪武三十一年闰五月朱元璋崩逝后朱允炆即位并确定次年改元建文；同一次皇位交接被拆成两条重复正文。'
  },
  {
    canonicalId: 'three-kingdoms-0272-xi-ling-zhi-zhan',
    removedId: 'three-kingdoms-0272-xiling',
    reason: '两条均记272年步阐据西陵降晋、陆抗围城并击退晋援、攻克西陵处置步阐；时间、参战者、地点和直接结果完全相同。'
  },
  {
    canonicalId: 'three-kingdoms-0219-liu-bei-han-zhong',
    removedId: 'three-kingdoms-0221-liu-bei-han-zhong-wang',
    reason: '两条均记刘备取得汉中后进位汉中王；该事发生于建安二十四年即219年，221年条目属于错年重复，保留汉末分片记录。'
  },
  {
    canonicalId: 'five-dynasties-0948-later-han-succession',
    removedId: 'five-dynasties-948-later-han-rule',
    reason: '后条把947年后汉建国与948年刘知远去世、刘承祐继位重复聚合；947年建国已有独立事件，后条的948年锚点与直接结果和继位事件相同。'
  },
  {
    canonicalId: 'five-dynasties-0930-an-chonghui',
    removedId: 'five-dynasties-0931-later-tang-crisis',
    reason: '0931卡与0930卡均记安重诲出镇河中、被解除职权并与诸子一同被杀；0930卡已覆盖930至931年全过程，主体、行动、地点和直接结果相同。'
  },
  {
    canonicalId: 'five-dynasties-0936-later-jin',
    removedId: 'five-dynasties-0937-shi-jong-gui',
    reason: '0937卡所记石敬瑭起兵、向契丹求援、受册称帝、后唐灭亡与入洛均发生于936年，已由0936过程完整覆盖，属于错年重复卡。'
  }
];
const existingRemoved = new Set(decisions.sameOccurrence.map((item) => item.removedId));
for (const item of requiredMerges) {
  if (!existingRemoved.has(item.removedId)) decisions.sameOccurrence.push(item);
}

const redirect = new Map();
const merged = [];
for (const item of requiredMerges) {
  const canonical = locate(item.canonicalId);
  const removed = locate(item.removedId);
  if (!canonical || !removed) continue;
  redirect.set(removed.event.id, canonical.event.id);
  canonical.event.people = unique([...canonical.event.people, ...removed.event.people]);
  canonical.event.places = unique([...canonical.event.places, ...removed.event.places]);
  canonical.event.topics = unique([...canonical.event.topics, ...removed.event.topics]);
  canonical.event.regimeIds = unique([
    ...(canonical.event.regimeIds || []),
    canonical.dynastyId,
    ...(removed.event.regimeIds || []),
    removed.dynastyId
  ]);
  const canonicalDetail = canonical.shard.details[canonical.event.id];
  const removedDetail = removed.shard.details[removed.event.id];
  if (canonicalDetail && removedDetail) {
    const evidence = new Map((canonicalDetail.evidence || []).map((source) => [source.url || source.title, source]));
    for (const source of removedDetail.evidence || []) evidence.set(source.url || source.title, source);
    canonicalDetail.evidence = [...evidence.values()];
  }
  removed.shard.events = removed.shard.events.filter((event) => event.id !== removed.event.id);
  delete removed.shard.details[removed.event.id];
  delete removed.shard.processes[removed.event.id];
  merged.push(item);
}

// 《宋史》卷二、卷四百八十一均将刘鋹出降系于开宝四年二月；
// 用可计算日期修正被合并记录中错误的“十一月”锚点。
const southernHan = locate('five-dynasties-0971-southern-han');
if (southernHan) {
  southernHan.event.date = '开宝四年二月四日（971年）';
  southernHan.event.temporal = {
    start: { year: 971, month: 2, day: 4, leapMonth: false },
    end: null,
    calendar: 'chinese-lunisolar',
    precision: 'day',
    certainty: 'confirmed'
  };
  southernHan.shard.details[southernHan.event.id].evidence = [
    { title: '《宋史》卷2·太祖本纪二', url: 'https://zh.wikisource.org/zh/宋史/卷002' },
    { title: '《宋史》卷481·南汉世家', url: 'https://zh.wikisource.org/zh/宋史_(四庫全書本)/卷481' },
    { title: '《宋史纪事本末》卷5·平南汉', url: 'https://zh.wikisource.org/wiki/宋史紀事本末/卷05' }
  ];
  southernHan.shard.details[southernHan.event.id].disputes = [];
}

const liaoCentralPlains = locate('liao-947-liao-rule-china');
if (liaoCentralPlains) {
  liaoCentralPlains.event.title = '辽廷接管开封后北撤';
  liaoCentralPlains.event.summary = '947年，耶律德光进入开封，改国号大辽、改元大同，并任官接收后晋州县；辽军征发粮畜引起州镇离叛后，他率军离开开封北返，途中病逝于栾城，辽军随之撤出中原腹地。';
  liaoCentralPlains.event.people = unique([...liaoCentralPlains.event.people, '耶律阮']);
  liaoCentralPlains.event.places = unique([...liaoCentralPlains.event.places, '栾城']);
  liaoCentralPlains.event.topics = ['后晋灭亡', '开封接收', '辽军北撤'];
  liaoCentralPlains.shard.details[liaoCentralPlains.event.id] = {
    id: liaoCentralPlains.event.id,
    chronology: [
      { marker: '947年正月', title: '耶律德光进入开封', text: '辽军灭后晋后进入开封，耶律德光接受后晋官员朝见，改国号为大辽、改元大同，并任命官员接管部分州县。' },
      { marker: '入城后', title: '征发激起州镇离叛', text: '辽军向中原州县征取粮草和牲畜，各地节度使、军民相继拒绝辽廷调遣，开封以外的道路与州镇难以稳定控制。' },
      { marker: '947年春', title: '辽军离开开封北返', text: '耶律德光决定率主力从开封北还，中原没有留下能够统辖诸镇的常设军队，后晋旧地转入刘知远等势力争夺。' },
      { marker: '北返途中', title: '耶律德光病逝', text: '耶律德光行至栾城一带病逝，随军诸将此后拥立耶律阮；北返军继续撤离，中原州县不再受辽廷直接控制。' }
    ],
    evidence: [
      { title: '《辽史》卷4·太宗纪下', url: 'https://zh.wikisource.org/zh-hans/遼史/卷4' },
      { title: '《资治通鉴》卷286·后汉纪一', url: 'https://zh.wikisource.org/zh-hans/資治通鑑/卷286' }
    ],
    disputes: []
  };
}

const xiling = locate('three-kingdoms-0272-xi-ling-zhi-zhan');
if (xiling) {
  xiling.event.title = '陆抗平定西陵之叛';
  xiling.event.summary = '272年，吴将步阐据西陵降晋，晋军分路接应；陆抗一面围困西陵，一面分兵牵制羊祜、徐胤，自率主力击退杨肇援军，随后攻克西陵，步阐及主要同谋被处死。';
  xiling.event.people = ['陆抗', '步阐', '羊祜', '杨肇', '徐胤', '孙遵', '留虑'];
  xiling.event.places = ['西陵', '江陵', '建平', '赤溪', '故市'];
  xiling.event.topics = ['西陵之战', '吴晋对峙', '荆州防御'];
  xiling.shard.details[xiling.event.id] = {
    id: xiling.event.id,
    chronology: [
      { marker: '凤凰元年', title: '步阐据西陵降晋', text: '西陵督步阐接到征召后担心失职获罪，遂据城降晋，并遣子弟到洛阳为质；晋廷授予官爵，准备从荆州方向接应。' },
      { marker: '陆抗进军西陵', title: '先筑内外围垒', text: '陆抗命左奕、吾彦、蔡贡等赶赴西陵，从赤溪到故市修筑围垒，内面封锁步阐，外面防备晋援；诸将主张立即攻城，陆抗认为城坚粮足，坚持先完成围备。' },
      { marker: '晋军分路来援', title: '吴军分兵牵制三路晋军', text: '羊祜率军趋江陵，徐胤率水军向建平，杨肇进抵西陵。陆抗命孙遵守南岸牵制羊祜，留虑等拒徐胤，自己率主力凭围垒迎击杨肇。' },
      { marker: '相持一月后', title: '杨肇败退，吴军攻克西陵', text: '杨肇军相持月余后夜遁，陆抗以鼓声和轻兵追迫，晋军溃散，羊祜、徐胤也撤军。陆抗继而攻下西陵，处死步阐及主要同谋，其余守军获赦。' }
    ],
    evidence: [
      { title: '《三国志》卷58·吴书·陆抗传', url: 'https://zh.wikisource.org/zh-hans/三國志/卷58' },
      { title: '《资治通鉴》卷79·晋纪一', url: 'https://zh.wikisource.org/zh-hans/資治通鑑/卷079' }
    ],
    disputes: []
  };
}

const hanzhongKingship = locate('three-kingdoms-0219-liu-bei-han-zhong');
if (hanzhongKingship) {
  hanzhongKingship.event.people = hanzhongKingship.event.people.filter((name) => name !== '刘禅');
  const zhugeLiang = Object.values(hanzhongKingship.shard.people)
    .find((person) => person.profile?.name === '诸葛亮');
  if (zhugeLiang && !(zhugeLiang.story || []).some((story) => story.id === hanzhongKingship.event.id)) {
    zhugeLiang.story = [...(zhugeLiang.story || []), projectStory(hanzhongKingship.event)];
  }
}

const laterHanSuccession = locate('five-dynasties-0948-later-han-succession');
if (laterHanSuccession) {
  laterHanSuccession.event.people = ['刘知远', '刘承祐', '杨邠', '史弘肇', '郭威'];
  laterHanSuccession.event.places = ['开封'];
  laterHanSuccession.event.topics = ['后汉', '皇位继承', '顾命辅政'];
  laterHanSuccession.shard.details[laterHanSuccession.event.id] = {
    id: laterHanSuccession.event.id,
    chronology: [
      { marker: '乾祐元年正月', title: '刘知远病势加重', text: '刘知远在开封病重，召杨邠、史弘肇、郭威等入宫受顾命，安排朝政、侍卫和外军分别由几名重臣掌管。' },
      { marker: '正月十一日', title: '刘知远去世', text: '刘知远去世，后汉中枢发丧并执行遗命；政权建立不足一年，河东旧将和后晋旧臣都需要重新确认效忠对象。' },
      { marker: '其后', title: '刘承祐即皇帝位', text: '十八岁的刘承祐即位，沿用乾祐年号；杨邠主管政务，史弘肇掌侍卫亲军，郭威等负责外军与地方军事。' },
      { marker: '继位初期', title: '顾命大臣共同处理军政', text: '刘承祐即位后，杨邠等依顾命分掌机务和军队，朝廷日常诏令、宿卫与外军调度分别经由这些大臣办理。' }
    ],
    evidence: [
      { title: '《旧五代史》卷101·汉书·高祖纪下', url: 'https://zh.wikisource.org/zh-hans/舊五代史/卷101' },
      { title: '《资治通鉴》卷287·后汉纪二', url: 'https://zh.wikisource.org/zh-hans/資治通鑑/卷287' }
    ],
    disputes: []
  };
}

const redirectIds = (ids, ownId) => unique((ids || []).map((id) => redirect.get(id) || id).filter((id) => id !== ownId));
for (const shard of shards.values()) {
  const shardEventIds = new Set(shard.events.map((event) => event.id));
  for (const event of shard.events) {
    event.afterEventIds = redirectIds(event.afterEventIds, event.id).filter((eventId) => shardEventIds.has(eventId));
  }
  for (const process of Object.values(shard.processes)) {
    for (const subevent of process.subevents || []) subevent.afterEventIds = redirectIds(subevent.afterEventIds, subevent.id);
  }
  for (const event of shard.events) {
    const detail = shard.details[event.id];
    if (detail) event.sourceCount = sourceWorkCount(detail);
    if (event.kind === 'process') event.processCount = shard.processes[event.id]?.subevents?.length || 0;
    else delete event.processCount;
  }
}

const eventById = new Map([...shards.values()].flatMap((shard) => shard.events).map((event) => [event.id, event]));
const synchronizeStories = (people, allowedEventIds = null) => {
  for (const record of Object.values(people)) {
    const stories = new Map();
    for (const item of record.story || []) {
      const oldId = typeof item === 'string' ? item : item.id;
      const eventId = redirect.get(oldId) || oldId;
      if (allowedEventIds && !allowedEventIds.has(eventId)) continue;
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
  synchronizeStories(shard.people, new Set(shard.events.map((event) => event.id)));
  dynasty.counts = {
    events: shard.events.length,
    details: Object.keys(shard.details).length,
    processes: Object.keys(shard.processes).length,
    people: Object.keys(shard.people).length
  };
  eventCount += shard.events.length;
  subEventCount += Object.values(shard.processes).reduce((sum, process) => sum + (process.subevents?.length || 0), 0);
  dynastyPersonCount += Object.keys(shard.people).length;
  await Promise.all([
    writeJson(path.join(shard.root, 'events.json'), shard.events),
    writeJson(path.join(shard.root, 'details.json'), shard.details),
    writeJson(path.join(shard.root, 'processes.json'), shard.processes),
    writeJson(path.join(shard.root, 'people.json'), shard.people)
  ]);
}

const sharedPeopleFile = path.join(DATA_ROOT, 'shared', 'people.json');
const sharedPeople = await readJson(sharedPeopleFile);
synchronizeStories(sharedPeople);
await writeJson(sharedPeopleFile, sharedPeople);
manifest.eventCount = eventCount;
manifest.subEventCount = subEventCount;
manifest.personCount = dynastyPersonCount + Object.keys(sharedPeople).length;
await Promise.all([writeJson(manifestFile, manifest), writeJson(DECISIONS_FILE, decisions)]);

console.log(JSON.stringify({ merged, distinctAdded: decisions.distinctRelations.length, eventCount }, null, 2));
