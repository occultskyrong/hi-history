import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const JIN_ROOT = path.join(DATA_ROOT, 'jin');
const WRITE = process.argv.includes('--write');

const removals = new Set([
  // Misdated or unsupported cards.
  'jin-1155-海陵王迁都汴京',
  'jin-1162-金世宗与南宋议和',
  'jin-1216-金朝与西夏联合抗蒙',
  'jin-1228-金哀宗试图联夏抗蒙',
  // Same occurrence is retained under the more specific, source-backed card.
  'jin-1189-zhangzong',
  'jin-1189-zhangzong-mingchang',
  'jin-1201-zhangzong-law-compilation',
  'jin-1208-weishao',
  'jin-1224-xuanzong-beng'
]);

const unverifiedSecondSourceUrls = new Set([
  'https://zh.wikisource.org/wiki/續資治通鑑/卷092',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷093',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷120',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷125',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷128',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷129',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷130',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷138',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷144',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷147',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷152',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷155',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷159',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷160',
  'https://zh.wikisource.org/wiki/續資治通鑑/卷164'
]);

const pointTime = (year, month = null, calendar = 'unknown') => ({
  start: { year, month, day: null, leapMonth: month === null ? null : false },
  end: null,
  calendar,
  precision: month === null ? 'year' : 'month',
  certainty: 'confirmed'
});

const evidence = (title, url) => ({ title, url });
const step = (marker, title, text) => ({ marker, title, text });

const corrections = {
  'jin-1124-金与宋缔结海上之盟': {
    event: {
      year: 1120,
      date: '宋宣和二年（1120）',
      temporal: pointTime(1120),
      summary: '宋徽宗派赵良嗣由海路至金，商议共同攻辽及燕、云归属；宋金约定金军取辽中京、宋军取燕京，宋朝把原输辽的岁币转输金朝。',
      sourceCount: 2,
      afterEventIds: []
    },
    detail: {
      chronology: [
        step('宣和二年二月', '赵良嗣至金议取燕、云', '赵良嗣奉宋命到金朝，向完颜阿骨打商议联兵攻辽和燕、云地区的归属。'),
        step('同年', '宋金议定攻辽分工', '双方议定金军进取辽中京，宋军进取燕京；宋朝原给辽的岁币改由宋朝输给金朝。'),
        step('议定之后', '海路使节继续往返', '宋金使节仍经登、莱与金境之间的海路往返，安排后续的对辽军事合作。')
      ],
      evidence: [
        evidence('《宋史》卷四百七十二·赵良嗣传', 'https://zh.wikisource.org/zh/宋史/卷472'),
        evidence('《资治通鉴后编》卷一百·宣和二年宋使议金', 'https://zh.wikisource.org/zh-hans/資治通鑑後編_(四庫全書本)/卷100')
      ],
      disputes: []
    }
  },
  'jin-1189-daan-palace-succession': {
    event: {
      date: '金大定二十九年正月（1189）',
      title: '金章宗继位',
      summary: '大定二十九年正月，金世宗去世，皇太孙完颜璟在梓宫前即位；金廷随即诏告中外，迁世宗梓宫于大安殿，并向宋、高丽、西夏报丧。',
      sourceCount: 2,
      afterEventIds: []
    },
    detail: {
      chronology: [
        step('大定二十九年正月癸巳', '金世宗去世，完颜璟即位', '《金史·章宗本纪》记载，金世宗去世后，完颜璟于梓宫前即皇帝位。'),
        step('正月丙申', '金廷诏告中外', '章宗下诏告知中外，并施行赦恩和租税蠲免等措施。'),
        step('正月己亥至甲辰', '迁梓宫并向邻国报丧', '金廷把世宗梓宫迁至大安殿，又命使者向宋、高丽和西夏报告国丧。')
      ],
      evidence: [
        evidence('《金史》卷九·章宗本纪一', 'https://zh.wikisource.org/zh/金史/卷9'),
        evidence('《钦定重订大金国志》卷十九·章宗即位', 'https://zh.wikisource.org/zh-hans/欽定重訂大金國志_(四庫全書本)/卷19')
      ],
      disputes: []
    }
  },
  'jin-1195-金朝与南宋嘉定和议': {
    event: {
      year: 1208,
      date: '金泰和八年、宋嘉定元年（1208）',
      temporal: pointTime(1208),
      title: '开禧战争后宋金议和',
      summary: '开禧战争停战后，南宋与金朝议和。宋廷交出韩侂胄首级，增加岁币并交纳犒军银；金方同意归还淮南、陕西所取州地，双方恢复以使节处理边境事务。',
      sourceCount: 2,
      afterEventIds: ['jin-1206-南宋开禧北伐']
    },
    detail: {
      chronology: [
        step('嘉定元年', '南宋重新向金议和', '韩侂胄被杀后，南宋遣使向金求和，金方提出增加岁币、交出倡议用兵者首级和给付犒军金帛等条件。'),
        step('和议交涉中', '宋廷交出韩侂胄首级', '宋廷开棺取韩侂胄首级送交金方，作为结束战争的交涉条件之一。'),
        step('和议成立后', '金方归还部分所取州地', '金方同意归还淮南、陕西所取地区，宋金边境转入停战与使节往来。')
      ],
      evidence: [
        evidence('《宋史》卷四百三十七·真德秀传', 'https://zh.wikisource.org/zh-hans/宋史_(四庫全書本)/卷437'),
        evidence('《钦定续通志》卷六百十七·韩侂胄与嘉定议和', 'https://zh.wikisource.org/zh-hans/欽定續通志_(四庫全書本)/卷617')
      ],
      disputes: []
    }
  },
  'jin-1201-taihe-code': {
    event: {
      summary: '泰和元年，金廷修成《泰和律义》三十卷，并编成《律令》《新定敕条》《六部格式》等；新书分十二篇、五百六十三条，书成后朝廷下诏于次年五月颁行。',
      sourceCount: 1,
      afterEventIds: []
    },
    detail: {
      chronology: [
        step('泰和元年', '金廷修成《泰和律义》', '新修律书分十二篇，共五百六十三条，附注说明条文含义，并以疏义解释疑义。'),
        step('书成后', '相关令、敕条和格式一并编定', '金廷同时编成《律令》二十卷、《新定敕条》三卷和《六部格式》三十卷。'),
        step('泰和元年年末', '朝廷诏次年五月颁行', '司空襄将新书进呈后，朝廷下诏定于次年五月向各地颁行。')
      ],
      evidence: [
        evidence('《金史》卷四十五·刑志', 'https://zh.wikisource.org/zh-hans/金史/卷45')
      ],
      disputes: []
    }
  },
  'jin-1208-zhangzong-death-yongji': {
    event: {
      date: '金泰和八年十一月（1208）',
      title: '金章宗去世，卫绍王继位',
      summary: '泰和八年十一月，金章宗去世。元妃李氏、平章政事完颜匡等传遗诏拥立卫王完颜永济；永济举哀后即皇帝位，次日百官在大安殿朝见。',
      sourceCount: 1,
      afterEventIds: []
    },
    detail: {
      chronology: [
        step('泰和八年十一月', '章宗病重，卫王奉召入朝', '卫王完颜永济自武定军入朝时，章宗已患病；卫王原欲辞行，章宗留下他在京。'),
        step('章宗去世后', '近臣传遗诏立卫王', '元妃李氏、黄门李新喜与平章政事完颜匡等传遗诏，拥立卫王完颜永济。'),
        step('继位次日', '百官在大安殿朝见', '完颜永济一度辞让，后承诏举哀并即位；次日百官在大安殿朝见新君。')
      ],
      evidence: [
        evidence('《金史》卷十三·卫绍王本纪', 'https://zh.wikisource.org/zh-hans/金史_(四庫全書本)/卷013'),
        evidence('《续资治通鉴》卷一百五十八·泰和八年继统', 'https://zh.wikisource.org/zh-hans/續資治通鑑/卷158')
      ],
      disputes: []
    }
  },
  'jin-1224-aizong': {
    event: {
      date: '金元光二年十二月',
      title: '金哀宗继位',
      summary: '金宣宗去世后，皇太子完颜守绪于元光二年十二月即皇帝位，是为金哀宗；新朝后改元正大，金廷继续在南京开封署理军国政事。',
      sourceCount: 2,
      afterEventIds: []
    },
    detail: {
      chronology: [
        step('元光二年', '金宣宗去世', '金宣宗去世后，南京开封的朝廷进入继承交接。'),
        step('元光二年十二月辛卯', '完颜守绪即皇帝位', '皇太子完颜守绪即皇帝位，成为金哀宗。'),
        step('正大元年', '新朝改元正大', '哀宗继位后的新年改元正大，金廷继续以南京开封为朝廷驻地。')
      ],
      evidence: [
        evidence('《金史》卷十七·哀宗本纪上', 'https://zh.wikisource.org/zh-hans/金史/卷17')
      ],
      disputes: []
    }
  }
};

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, data) => writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
const sourceWork = (source) => String(source?.title || '').match(/《[^》]+》/u)?.[0] || String(source?.title || '').split('·')[0].trim();
const sourceCount = (detail) => new Set((detail?.evidence || []).map(sourceWork).filter(Boolean)).size;

const [manifest, events, details, people] = await Promise.all([
  readJson(path.join(DATA_ROOT, 'manifest.json')),
  readJson(path.join(JIN_ROOT, 'events.json')),
  readJson(path.join(JIN_ROOT, 'details.json')),
  readJson(path.join(JIN_ROOT, 'people.json'))
]);

const expected = new Set(Object.keys(corrections));
const present = new Set(events.map((event) => event.id));
const missing = [...expected].filter((id) => !present.has(id));
if (missing.length) throw new Error(`Expected Jin event IDs are absent: ${missing.join(', ')}`);

let removedEvidence = 0;
for (const detail of Object.values(details)) {
  const before = detail.evidence || [];
  detail.evidence = before.filter((item) => !unverifiedSecondSourceUrls.has(item.url));
  removedEvidence += before.length - detail.evidence.length;
}

for (const [id, correction] of Object.entries(corrections)) {
  const event = events.find((item) => item.id === id);
  Object.assign(event, correction.event);
  Object.assign(details[id], correction.detail);
}

const retainedEvents = events.filter((event) => !removals.has(event.id));
for (const event of retainedEvents) event.sourceCount = sourceCount(details[event.id]);
for (const id of removals) delete details[id];

let removedStories = 0;
let refreshedStories = 0;
const byId = new Map(retainedEvents.map((event) => [event.id, event]));
for (const person of Object.values(people)) {
  if (!Array.isArray(person.story)) continue;
  const before = person.story.length;
  person.story = person.story.filter((story) => !removals.has(story.id));
  removedStories += before - person.story.length;
  for (let index = 0; index < person.story.length; index += 1) {
    const story = person.story[index];
    const event = byId.get(story.id);
    if (!event) continue;
    const projected = {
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
    if (event.kind === 'process') projected.processCount = event.processCount;
    if (event.regimeIds) projected.regimeIds = event.regimeIds;
    if (JSON.stringify(story) !== JSON.stringify(projected)) {
      person.story[index] = projected;
      refreshedStories += 1;
    }
  }
}

const jin = manifest.dynasties.find((item) => item.id === 'jin');
if (!jin) throw new Error('Jin dynasty is absent from manifest');
const previousEventCount = jin.counts.events;
jin.counts.events = retainedEvents.length;
jin.counts.details = Object.keys(details).length;
manifest.eventCount += retainedEvents.length - previousEventCount;

const report = {
  mode: WRITE ? 'write' : 'dry-run',
  removedEventIds: [...removals],
  correctedEventIds: Object.keys(corrections),
  removedEvidence,
  removedStories,
  refreshedStories,
  manifest: { eventCount: manifest.eventCount, jinCounts: jin.counts },
  sourceCounts: Object.fromEntries(Object.keys(corrections).map((id) => [id, byId.get(id)?.sourceCount]))
};

if (WRITE) {
  await Promise.all([
    writeJson(path.join(JIN_ROOT, 'events.json'), retainedEvents),
    writeJson(path.join(JIN_ROOT, 'details.json'), details),
    writeJson(path.join(JIN_ROOT, 'people.json'), people),
    writeJson(path.join(DATA_ROOT, 'manifest.json'), manifest)
  ]);
}
console.log(JSON.stringify(report, null, 2));
