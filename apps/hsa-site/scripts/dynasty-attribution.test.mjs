import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));

assert.equal(manifest.schemaVersion, 5);
for (const dynasty of manifest.dynasties) {
  const { officialRange, coverageRange, periods } = dynasty;
  assert.ok(officialRange && Number.isInteger(officialRange.start) && Number.isInteger(officialRange.end), `${dynasty.id}: 缺少正式朝代区间`);
  assert.deepEqual(coverageRange, { start: periods[0].start, end: periods.at(-1).end }, `${dynasty.id}: 资料覆盖区间与时期不一致`);

  const officialPeriods = periods.filter((period) => period.relation === 'official');
  assert.equal(officialPeriods[0].start, officialRange.start, `${dynasty.id}: 正式时期起点错误`);
  assert.equal(officialPeriods.at(-1).end, officialRange.end, `${dynasty.id}: 正式时期终点错误`);
  for (let index = 0; index < periods.length; index += 1) {
    const period = periods[index];
    assert.ok(['prelude', 'official', 'continuation'].includes(period.relation), `${dynasty.id}/${period.id}: relation 非法`);
    if (index > 0) assert.equal(periods[index - 1].end + 1, period.start, `${dynasty.id}: 时期存在空档或重叠`);
    if (period.relation === 'prelude') assert.ok(period.end < officialRange.start, `${dynasty.id}/${period.id}: 前史进入正式区间`);
    if (period.relation === 'official') assert.ok(period.start >= officialRange.start && period.end <= officialRange.end, `${dynasty.id}/${period.id}: 正式时期越界`);
    if (period.relation === 'continuation') assert.ok(period.start > officialRange.end, `${dynasty.id}/${period.id}: 延续时期进入正式区间`);
  }

  const events = await readJson(path.join(DATA_ROOT, dynasty.slug, 'events.json'));
  for (const event of events) {
    const matches = periods.filter((period) => event.year >= period.start && event.year <= period.end);
    assert.equal(matches.length, 1, `${dynasty.id}/${event.id}: 事件必须唯一归入一个时期`);
    const expectedRelation = event.year < officialRange.start
      ? 'prelude'
      : event.year > officialRange.end ? 'continuation' : 'official';
    assert.equal(matches[0].relation, expectedRelation, `${dynasty.id}/${event.id}: 事件与朝代区间关系错误`);
  }
}

const threeKingdoms = await readJson(path.join(DATA_ROOT, 'three-kingdoms', 'events.json'));
assert.ok(threeKingdoms.every((event) => event.year >= 220), '三国分片不得包含220年以前事件');

const han = await readJson(path.join(DATA_ROOT, 'han', 'events.json'));
const hanSlugToId = new Map(han.map((event) => [event.eventSlug, event.id]));
const migratedHanIds = [
  'three-kingdoms-0195-sun-ce-jiang-dong',
  'three-kingdoms-0197-cao-cao-zhang-xiu',
  'three-kingdoms-0199-yuan-shao-gong-sun-zan',
  'three-kingdoms-0200-guan-yu-ci-cao',
  'three-kingdoms-0200-guan-yu-jiang-cao',
  'three-kingdoms-0200-liu-bei-yuan-shao',
  'three-kingdoms-0200-sun-ce-yu-ci',
  'three-kingdoms-0201-liu-bei-liu-biao',
  'three-kingdoms-0207-cao-cao-bei-fa',
  'three-kingdoms-0207-guo-jia-zu',
  'three-kingdoms-0207-san-gu-mao-lu',
  'three-kingdoms-0208-cao-cao-kong-rong',
  'three-kingdoms-0209-liu-bei-jie-zhou',
  'three-kingdoms-0210-zhou-yu-zu',
  'three-kingdoms-0211-cao-cao-guan-zhong',
  'three-kingdoms-0213-cao-cao-shuai-shu',
  'three-kingdoms-0214-cao-cao-fu-hou',
  'three-kingdoms-0214-pang-tong-zu',
  'three-kingdoms-0215-cao-cao-han-zhong',
  'three-kingdoms-0215-guan-yu-dan-dao',
  'three-kingdoms-0215-zhang-he-ba-xi',
  'three-kingdoms-0216-cao-cao-cui-yan',
  'three-kingdoms-0217-cao-pi-tai-zi',
  'three-kingdoms-0218-cao-cao-geng-ji',
  'three-kingdoms-0219-cao-cao-yang-xiu',
  'three-kingdoms-0219-liu-bei-han-zhong'
];
const hanIds = new Set(han.map((event) => event.eventSlug));
assert.deepEqual(migratedHanIds.filter((id) => !hanIds.has(id)), [], '26条汉末事件必须全部归入汉分片');
assert.ok(migratedHanIds.every((id) => !threeKingdoms.some((event) => event.eventSlug === id)), '迁入汉分片的事件不得残留在三国分片');

const mergedIds = [
  'three-kingdoms-0200-guan-yu-yan-liang',
  'three-kingdoms-0208-liu-biao-zu',
  'three-kingdoms-0214-fa-zheng-shu-jun-shou',
  'three-kingdoms-0219-guan-yu-fan-cheng',
  'three-kingdoms-0219-lv-meng-jing-zhou',
  'three-kingdoms-0200-sun-quan-chu-zheng',
  'three-kingdoms-0215-cao-cao-bu-qu-shu',
  'three-kingdoms-0215-zhang-fei-zhang-he'
];
assert.ok(mergedIds.every((id) => !hanIds.has(id) && !threeKingdoms.some((event) => event.eventSlug === id)), '8条合并事件不得作为独立事件残留');

const hanPeople = await readJson(path.join(DATA_ROOT, 'han', 'people.json'));
for (const event of han.filter((candidate) => migratedHanIds.includes(candidate.eventSlug))) {
  for (const name of event.people || []) {
    const projection = Object.values(hanPeople).find((person) => person.profile?.name === name);
    assert.ok(projection, `${event.id}: 汉分片缺少人物投影 ${name}`);
    assert.ok(projection.story?.some((story) => story.id === event.id), `${event.id}: ${name}的汉分片故事线缺失该事件`);
    assert.equal(projection.profile.period, '汉', `${event.id}: ${name}的人物期间未更新为汉`);
  }
}
const threeKingdomsPeople = await readJson(path.join(DATA_ROOT, 'three-kingdoms', 'people.json'));
const removedFromThreeKingdoms = new Set(migratedHanIds.map((s) => hanSlugToId.get(s)).filter((v) => v !== undefined));
assert.ok(
  Object.values(threeKingdomsPeople).every((person) => (person.story || []).every((story) => !removedFromThreeKingdoms.has(story.id))),
  '三国人物故事线不得引用已迁入或归并的汉末事件'
);

const hanDetails = await readJson(path.join(DATA_ROOT, 'han', 'details.json'));
const redCliffsUrls = hanDetails[String(hanSlugToId.get('han-0208-red-cliffs'))].evidence.map((source) => source.url).filter(Boolean);
assert.equal(new Set(redCliffsUrls).size, redCliffsUrls.length, '赤壁事件 evidence URL 不得重复');

const qin = await readJson(path.join(DATA_ROOT, 'qin', 'events.json'));
for (const [id, year] of [
  ['zhou--250-qin-zhuangxiang-wang', -250],
  ['zhou--240-qin-zheng-ascends', -247],
  ['zhou--230-lao-ai-rebellion', -238],
  ['zhou--220-lu-wei-exiled', -235]
]) {
  assert.equal(qin.find((event) => event.eventSlug === id)?.year, year, `${id}: 秦国前史归属或年份错误`);
}
const qinPeople = await readJson(path.join(DATA_ROOT, 'qin', 'people.json'));
const zhouPeople = await readJson(path.join(DATA_ROOT, 'zhou', 'people.json'));
for (const name of ['秦庄襄王', '吕不韦', '嫪毐']) {
  const projection = Object.values(qinPeople).find((person) => person.profile?.name === name);
  assert.ok(projection, `秦分片缺少前史人物 ${name}`);
  assert.equal(projection.profile.period, '秦', `${name}: 人物期间未更新为秦`);
  assert.ok(!Object.values(zhouPeople).some((person) => person.profile?.name === name), `${name}: 人物投影不得残留在周分片`);
}
const qinPreludeIds = new Set([
  'zhou--250-qin-zhuangxiang-wang',
  'zhou--240-qin-zheng-ascends',
  'zhou--230-lao-ai-rebellion',
  'zhou--220-lu-wei-exiled'
]);
assert.ok(
  Object.values(zhouPeople).every((person) => (person.story || []).every((story) => !qinPreludeIds.has(story.id))),
  '周人物故事线不得引用已迁入秦分片的事件'
);

const fiveDynasties = manifest.dynasties.find((dynasty) => dynasty.slug === 'five-dynasties');
assert.deepEqual(fiveDynasties.officialRange, { start: 907, end: 979 }, '五代十国正式区间应从907年起');
// ADR-0002：id 均为整型，slug 字段保留可读标识
assert.deepEqual(fiveDynasties.periods[0], {
  id: fiveDynasties.periods[0].id, slug: 'five-dynasties-prehistory', name: '唐末诸镇建国前史', years: '902年—906年', start: 902, end: 906,
  relation: 'prelude', status: 'published', relationLabel: '建国前史'
});
assert.ok(Number.isInteger(fiveDynasties.periods[0].id), '时期 id 必须是整型主键');

const tang = await readJson(path.join(DATA_ROOT, 'tang', 'events.json'));
assert.ok(!tang.some((event) => event.id === 'tang-0617-liyuan-jinyang'), '李渊晋阳起兵不得在隋、唐重复存储');

console.log('dynasty attribution: PASS');
