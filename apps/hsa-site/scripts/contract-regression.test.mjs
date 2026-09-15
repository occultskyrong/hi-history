import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(SCRIPT_ROOT, '..');
const validator = path.join(SCRIPT_ROOT, 'validate-schema-v4.mjs');
const auditor = path.join(SCRIPT_ROOT, 'audit-content.mjs');
const packageVersion = JSON.parse(await readFile(path.join(SITE_ROOT, 'package.json'), 'utf8')).version;
const indexHtml = await readFile(path.join(SITE_ROOT, 'index.html'), 'utf8');
const schemaCatalog = JSON.parse(await readFile(path.join(SITE_ROOT, 'data', 'schema.json'), 'utf8'));
assert.equal(schemaCatalog.schemaVersion, 5, '页面数据结构目录必须对应 schema 5');
assert.equal(schemaCatalog.version, packageVersion, '页面数据结构目录必须与站点版本一致');
assert.ok(Array.isArray(schemaCatalog.tabs) && schemaCatalog.tabs.length >= 10, '数据结构页必须按主题提供子 Tab');
assert.equal(new Set(schemaCatalog.tabs.map((tab) => tab.id)).size, schemaCatalog.tabs.length, '数据结构子 Tab ID 不得重复');
const scoreGuide = schemaCatalog.tabs.find((tab) => tab.id === 'score-guide')?.guide;
const identityGuide = schemaCatalog.tabs.find((tab) => tab.id === 'identity-guide')?.guide;
for (const [name, guide] of [['算分说明', scoreGuide], ['重复事件检查', identityGuide]]) {
  assert.ok(guide?.title && guide.summary && guide.kicker, `${name}必须提供标题、说明和算法标识`);
  assert.ok(Array.isArray(guide.metrics) && guide.metrics.length >= 3, `${name}必须提供关键指标`);
  assert.ok(Array.isArray(guide.formulae) && guide.formulae.length > 0, `${name}必须提供计算表达式`);
  assert.ok(Array.isArray(guide.sections) && guide.sections.length >= 3, `${name}必须提供完整检查流程`);
}
assert.ok(scoreGuide.formulae.some((item) => item.expression.includes('3x² − 2x³')), '算分说明必须展示单调样条公式');
assert.ok(scoreGuide.formulae.some((item) => item.expression.includes('500000')), '算分说明必须展示确定性四舍五入公式');
assert.ok(scoreGuide.sections.some((section) => section.table?.rows?.some((row) => row.includes('politicalChange') && row.includes('200'))), '算分说明必须展示九维权重上限');
const identityGuideText = JSON.stringify(identityGuide);
for (const factor of ['时间范围兼容', '核心行动相同', '行动对象相同', '直接结果相同', '至少一项旁证重合']) assert.ok(identityGuideText.includes(factor), `重复事件检查缺少五要素：${factor}`);
for (const relation of ['same-occurrence', 'same-process-stage', 'causal-neighbor', 'different-occurrence']) assert.ok(identityGuideText.includes(relation), `重复事件检查缺少裁决关系：${relation}`);
for (const threshold of ['0.82', '0.68', '0.72']) assert.ok(identityGuideText.includes(threshold), `重复事件检查缺少候选阈值：${threshold}`);
const schemaClasses = schemaCatalog.tabs.flatMap((tab) => tab.classes || []);
const requiredClasses = ['Manifest', 'Dynasty', 'Period', 'EventSummary', 'EventTime', 'HistoricalDate', 'EventDetail', 'ChronologyStep', 'Evidence', 'EventProcess', 'SubEvent', 'ActorAction', 'ImpactScore', 'ScoreDimensions', 'PersonRecord', 'PersonProfile', 'PersonDetail', 'LifeStage', 'PersonStory', 'PersonProcessAction', 'PersonConnection'];
for (const className of requiredClasses) assert.ok(schemaClasses.some((item) => item.name === className), `数据结构页缺少 ${className}`);
for (const schemaClass of schemaClasses) {
  assert.ok(schemaClass.storage && schemaClass.purpose, `${schemaClass.name} 必须说明存储位置和用途`);
  assert.ok(Array.isArray(schemaClass.fields) && schemaClass.fields.length > 0, `${schemaClass.name} 必须列出字段`);
  assert.equal(new Set(schemaClass.fields.map((field) => field.name)).size, schemaClass.fields.length, `${schemaClass.name} 字段不得重复`);
  for (const field of schemaClass.fields) assert.ok(field.name && field.type && field.required && field.purpose, `${schemaClass.name} 字段定义不完整`);
}
assert.match(indexHtml, /data-view="schema">数据结构<\/button>/u, '顶部必须提供独立数据结构 Tab');
assert.match(indexHtml, /id="schema-view" role="tabpanel"/u, '数据结构必须使用独立面板');
assert.match(indexHtml, /function renderSchemaPanel\(\)/u, '数据结构子 Tab 必须可切换');
assert.match(indexHtml, /function schemaGuideHtml\(guide\)/u, '数据结构页必须支持方法说明渲染');
assert.match(indexHtml, /tab\.guide\?schemaGuideHtml\(tab\.guide\)/u, '方法说明必须在对应子 Tab 独立呈现');
const kindFunctionSource = indexHtml.match(/function eventKindHtml\(event\)\{[\s\S]*?\n    \}/u)?.[0];
assert.ok(kindFunctionSource, '页面必须提供事件类型标签渲染函数');
const eventKindHtml = Function(`"use strict";${kindFunctionSource};return eventKindHtml;`)();
assert.equal(eventKindHtml({ kind: 'point' }), '<span class="event-kind point" aria-label="事件类型：单点事件">单点事件</span>', 'point 必须显示为单点事件');
assert.equal(eventKindHtml({ kind: 'process', processCount: 4 }), '<span class="event-kind process" aria-label="事件类型：过程事件，共 4 个阶段">过程事件 · 4阶段</span>', 'process 必须显示类型和阶段数');
assert.equal(eventKindHtml({ kind: 'unknown' }), '<span class="event-kind unknown" aria-label="事件类型未标注">类型未标注</span>', '未知类型不得被误标为单点事件');
assert.match(indexHtml, /class="event-meta"[\s\S]*?\$\{eventKindHtml\(event\)\}/u, '类型标签必须随事件日期和标题呈现');
assert.match(indexHtml, /\.event-kind\.process\{/u, '过程事件必须有可辨识样式');
assert.match(indexHtml, /\.toolbar\{position:relative;/u, '顶部说明区必须随内容滚动，为年份条让出唯一吸顶位置');
assert.match(indexHtml, /\.year-nav\{position:sticky;z-index:9;top:0;/u, '年份条必须固定在中间内容滚动容器顶部');
assert.match(indexHtml, /\.year-section\{scroll-margin-top:64px\}/u, '年份跳转必须避开固定年份条');
const ISSUE_TYPES = [
  'sourceUnder2', 'invalidEvidenceUrl', 'duplicateEvidenceUrl', 'summaryShort', 'summaryLong',
  'chronologyUnder2', 'chronologyIncomplete', 'bannedSummary', 'bannedDetail', 'placeholderEvidence',
  'boilerplateDetail', 'exactRepeat', 'repeatHigh', 'repeatReview', 'subeventUnder180',
  'subeventOver700', 'personActionProjection', 'deprecatedSubeventField', 'scoreMetadataMissing',
  'topicsMissing', 'eventPersonProjection', 'actorPersonMissing', 'actorPersonNameMismatch',
  'orphanPersonAction'
];

const temporal = {
  start: { year: 100, month: null, day: null, leapMonth: null },
  end: null, calendar: 'unknown', precision: 'year', certainty: 'confirmed'
};
const dimensions = {
  politicalChange: 0, economicImpact: 0, militaryScale: 0, socialStructure: 0,
  ideologicalCultural: 0, internationalRelations: 0, territorialSovereignty: 0,
  institutionalLegacy: 0, historicalTurningPoint: 0
};
const score = () => ({
  algorithm: 'hpif-nine-dimension-smoothstep-v1', status: 'rated', dimensions,
  rawScore: 0, score: 0, evidence: 'adequate'
});
const baseFixture = () => ({
  manifest: {
    schemaVersion: 5, version: packageVersion, eventCount: 1, personCount: 1, subEventCount: 1, sharedPeople: 0,
    dynasties: [{
      id: 1000001, slug: 'test', name: '测试', years: '100年', status: 'published', counts: { events: 1, details: 1, processes: 1, people: 1 },
      officialRange: { start: 100, end: 100 }, coverageRange: { start: 100, end: 100 },
      periods: [{ id: 2000001, slug: 'official', name: '正式期', years: '100年', start: 100, end: 100, relation: 'official', relationLabel: '', status: 'published' }]
    }]
  },
  events: [{
    id: 3000001, eventSlug: 'test-0100-process', dynastyId: 1000001, periodId: 2000001, year: 100, date: '100年', temporal, afterEventIds: [], title: '测试过程',
    summary: '甲在测试地发布命令并完成可核对的处置，相关参与者随后依据该命令调整行动并留下直接结果记录。',
    people: ['甲'], peopleIds: [7000001], places: ['测试地'], topics: ['测试'], sourceCount: 2, major: false, kind: 'process', processCount: 1, impactScore: score()
  }],
  details: { '3000001': { id: 5000001, eventId: 3000001, eventSlug: 'test-0100-process', chronology: [], evidence: [
    { title: '《测试史》·卷一', url: 'https://example.test/source-a' },
    { title: '《测试录》·第一篇', url: 'https://example.test/source-b' }
  ], disputes: [] } },
  processes: { '3000001': {
    id: 6000001, eventId: 3000001, eventSlug: 'test-0100-process', title: '测试过程', span: '100年', overview: '用于验证过程事件契约的独立最小样本。', granularity: 'standard', subevents: [{
      id: 4000001, parentEventId: 3000001, subEventSlug: 'test-0100-process-01', sequence: 1, phase: '执行', date: '100年', temporal,
      afterEventIds: [], title: '甲执行命令', narrative: '甲在测试地接到命令后，先核对参与者和可用资源，再向相关人员说明处置次序。随后甲组织执行，记录了行动对象、实际步骤和当时可观察到的结果；现场人员据此调整安排，命令的直接效果得到保留。该叙述只记录本阶段事实，不用结论代替行动。',
      places: ['测试地'], certainty: 'confirmed', disputes: [], evidence: [{ title: '《测试史》·卷一', url: 'https://example.test/subevent-a' }],
      actorActions: [{ personId: 7000001, personSlug: 'jia', personName: '甲', role: '执行者', action: '组织并执行命令。', result: '留下可核对的直接处置记录。' }]
    }]
  } },
  people: { '7000001': { profile: { id: 7000001, personSlug: 'jia', name: '甲' }, story: [], processActions: [{
    processId: 6000001, processTitle: '测试过程', subEventId: 4000001, date: '100年', title: '甲执行命令',
    role: '执行者', action: '组织并执行命令。', result: '留下可核对的直接处置记录。'
  }] } },
  sharedPeople: {}
});

const writeFixture = async (root, fixture) => {
  const shard = path.join(root, 'test');
  await mkdir(shard, { recursive: true });
  await mkdir(path.join(root, 'shared'), { recursive: true });
  await Promise.all([
    writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest)),
    writeFile(path.join(shard, 'events.json'), JSON.stringify(fixture.events)),
    writeFile(path.join(shard, 'details.json'), JSON.stringify(fixture.details)),
    writeFile(path.join(shard, 'processes.json'), JSON.stringify(fixture.processes)),
    writeFile(path.join(shard, 'people.json'), JSON.stringify(fixture.people)),
    writeFile(path.join(root, 'shared', 'people.json'), JSON.stringify(fixture.sharedPeople))
  ]);
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const expectValidatorReject = async (name, mutate, expected) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hsa-contract-'));
  try {
    const fixture = baseFixture();
    mutate(fixture);
    await writeFixture(root, fixture);
    assert.throws(
      () => execFileSync(process.execPath, [validator, '--data-root', root], { encoding: 'utf8', stdio: 'pipe' }),
      (error) => `${error.stdout}${error.stderr}`.includes(expected),
      `${name} 必须被 schema 门禁拒绝`
    );
  } finally { await rm(root, { recursive: true, force: true }); }
};

await expectValidatorReject('缺失必填 summary', (fixture) => { fixture.events[0].summary = ''; }, 'id/date/title/summary');
await expectValidatorReject('unrated 携带数值', (fixture) => { fixture.events[0].impactScore = { algorithm: 'hpif-nine-dimension-smoothstep-v1', status: 'unrated', score: 0 }; }, 'unrated');
await expectValidatorReject('非法史料 URL', (fixture) => { fixture.details['3000001'].evidence[0].url = 'javascript:alert(1)'; }, '稳定的 http(s)');
await expectValidatorReject('processCount 不一致', (fixture) => { fixture.events[0].processCount = 2; }, 'processCount 不一致');
await expectValidatorReject('人物行动字段缺失', (fixture) => { fixture.processes['3000001'].subevents[0].actorActions[0].result = ''; }, '人物行动字段不完整');
await expectValidatorReject('详情 disputes 类型错误', (fixture) => { fixture.details['3000001'].disputes = '存在争议'; }, 'detail.disputes');
await expectValidatorReject('chronology 未声明字段', (fixture) => { fixture.details['3000001'].chronology = [{ marker: '100年', title: '步骤', text: '行动。', editorNote: '说明' }]; }, '未声明字段 editorNote');
await expectValidatorReject('过程缺少子事件', (fixture) => { fixture.processes['3000001'].subevents = []; fixture.events[0].processCount = 0; fixture.manifest.subEventCount = 0; }, 'process.subevents 必须是非空数组');
await expectValidatorReject('sequence 使用字符串', (fixture) => { fixture.processes['3000001'].subevents[0].sequence = '1'; }, 'sequence 必须是正整数');
await expectValidatorReject('子事件 disputes 元素类型错误', (fixture) => { fixture.processes['3000001'].subevents[0].disputes = [100]; }, 'disputes');
await expectValidatorReject('人物过程投影字段类型错误', (fixture) => { fixture.people['7000001'].processActions[0].date = 100; }, 'processActions[0]: 字段不完整');
await expectValidatorReject('评分关系枚举非法', (fixture) => { fixture.events[0].impactScore.primaryRelation = 'famous-event'; }, 'primaryRelation 非法');
await expectValidatorReject('评分证据枚举非法', (fixture) => { fixture.events[0].impactScore.evidence = 'maybe'; }, '评分 evidence 非法');
await expectValidatorReject('未声明事件字段', (fixture) => { fixture.events[0].editorComment = '临时说明'; }, '未声明字段 editorComment');
await expectValidatorReject('政权标签格式非法', (fixture) => { fixture.events[0].regimeIds = ['测试政权']; }, '小写 ASCII kebab-case');

const point = baseFixture();
point.events[0].kind = 'point';
delete point.events[0].processCount;
point.processes = {};
point.manifest.subEventCount = 0;
point.manifest.dynasties[0].counts.processes = 0;
point.details['3000001'].chronology = [{ marker: '100年', title: '第一步', text: '发生第一项可核对行动。' }];
const pointRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-contract-'));
try {
  await writeFixture(pointRoot, point);
  assert.throws(
    () => execFileSync(process.execPath, [validator, '--data-root', pointRoot], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => `${error.stdout}${error.stderr}`.includes('至少 2 个 chronology'),
    '普通事件缺少 chronology 步骤必须被拒绝'
  );
} finally { await rm(pointRoot, { recursive: true, force: true }); }

const dateConflict = clone(point);
dateConflict.manifest.eventCount = 2;
dateConflict.manifest.dynasties[0].counts.events = 2;
dateConflict.manifest.dynasties[0].counts.details = 2;
const earlier = dateConflict.events[0];
earlier.temporal = { start: { year: 100, month: 2, day: 2, leapMonth: false }, end: null, calendar: 'gregorian', precision: 'day', certainty: 'confirmed' };
const later = clone(earlier);
later.id = 3000002; later.eventSlug = 'test-0100-point-2';
later.temporal = { start: { year: 100, month: 2, day: 1, leapMonth: false }, end: null, calendar: 'gregorian', precision: 'day', certainty: 'confirmed' };
later.afterEventIds = [earlier.id];
dateConflict.events.push(later);
dateConflict.details[String(later.id)] = { ...clone(dateConflict.details[String(earlier.id)]), id: 5000002, eventId: later.id };
const dateConflictRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-contract-'));
try {
  await writeFixture(dateConflictRoot, dateConflict);
  assert.throws(
    () => execFileSync(process.execPath, [validator, '--data-root', dateConflictRoot], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => `${error.stdout}${error.stderr}`.includes('精确日期与 afterEventIds 方向冲突'),
    '精确日期和前置边相反时必须被拒绝'
  );
} finally { await rm(dateConflictRoot, { recursive: true, force: true }); }

const expectBaselineReject = async (name, mutate, expectedType) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hsa-content-'));
  try {
    const fixture = clone(baseFixture());
    mutate(fixture);
    await writeFixture(root, fixture);
    const baseline = path.join(root, 'baseline.json');
    await writeFile(baseline, JSON.stringify({
      schemaVersion: 1,
      baselineFor: { version: packageVersion, eventCount: 1, subEventCount: 1 },
      mode: 'current-issues-must-match-baseline',
      issues: Object.fromEntries(ISSUE_TYPES.map((key) => [key, []]))
    }));
    assert.throws(
      () => execFileSync(process.execPath, [auditor, '--data-root', root, '--all', '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
      (error) => JSON.parse(error.stdout).baseline.regressions[expectedType]?.length > 0,
      `${name} 必须作为新增内容债务被基线门禁拒绝`
    );
  } finally { await rm(root, { recursive: true, force: true }); }
};

await expectBaselineReject('重复史料 URL', (fixture) => { fixture.details['3000001'].evidence[1].url = fixture.details['3000001'].evidence[0].url; }, 'duplicateEvidenceUrl');
await expectBaselineReject('编辑性评价', (fixture) => { fixture.events[0].summary += '由此可见此事具有重要意义。'; }, 'bannedSummary');
await expectBaselineReject('过程概述编辑性对比', (fixture) => { fixture.processes['3000001'].overview = '此事不是单一行动，而是具有重要意义的过程。'; }, 'bannedDetail');
await expectBaselineReject('人物过程投影漂移', (fixture) => { fixture.people['7000001'].processActions = []; }, 'personActionProjection');
await expectBaselineReject('事件人物无法投影到人物表', (fixture) => { fixture.events[0].people = ['乙']; }, 'eventPersonProjection');
await expectBaselineReject('行动人物 ID 不存在', (fixture) => { fixture.processes['3000001'].subevents[0].actorActions[0].personId = 'missing'; }, 'actorPersonMissing');
await expectBaselineReject('行动人物显示名不一致', (fixture) => { fixture.processes['3000001'].subevents[0].actorActions[0].personName = '乙'; }, 'actorPersonNameMismatch');
await expectBaselineReject('人物行动没有反向行动记录', (fixture) => { fixture.people['7000001'].processActions[0].action = '不存在的行动。'; }, 'orphanPersonAction');
await expectBaselineReject('人物投影过程标题漂移', (fixture) => { fixture.people['7000001'].processActions[0].processTitle = '错误过程标题'; }, 'personActionProjection');
await expectBaselineReject('新增废弃子事件字段', (fixture) => { fixture.processes['3000001'].subevents[0].summary = '重复正文'; }, 'deprecatedSubeventField');
await expectBaselineReject('新增事件缺少主题', (fixture) => { fixture.events[0].topics = []; }, 'topicsMissing');

const worseningRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-content-'));
try {
  const fixture = clone(baseFixture());
  fixture.events[0].summary = '甲'.repeat(20);
  fixture.people['7000001'].processActions = [];
  fixture.processes['3000001'].subevents[0].actorActions.push({
    personId: 7000002, personSlug: 'yi', personName: '乙', role: '参与者', action: '参与执行命令。', result: '留下另一项记录。'
  });
  await writeFixture(worseningRoot, fixture);
  const baseline = path.join(worseningRoot, 'baseline.json');
  const approvedIssues = Object.fromEntries(ISSUE_TYPES.map((key) => [key, []]));
  approvedIssues.summaryShort = [{ dynastyId: 'test', id: fixture.events[0].id, locator: 'summary', value: 40 }];
  approvedIssues.personActionProjection = [{ dynastyId: 'test', id: fixture.events[0].id, subEventId: 4000001, locator: 'actorActions[0]:7000001' }];
  await writeFile(baseline, JSON.stringify({
    schemaVersion: 1,
    baselineFor: { version: packageVersion, eventCount: 1, subEventCount: 1 },
    mode: 'current-issues-must-match-baseline',
    issues: approvedIssues
  }));
  assert.throws(
    () => execFileSync(process.execPath, [auditor, '--data-root', worseningRoot, '--all', '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => {
      const regressions = JSON.parse(error.stdout).baseline.regressions;
      return regressions.summaryShort?.length === 1 && regressions.personActionProjection?.length === 1;
    },
    '既有短摘要继续缩短或同一子事件新增投影错误必须被拒绝'
  );
} finally { await rm(worseningRoot, { recursive: true, force: true }); }

const resolvedRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-content-'));
try {
  const fixture = clone(baseFixture());
  fixture.events[0].summary = '甲'.repeat(20);
  await writeFixture(resolvedRoot, fixture);
  const baseline = path.join(resolvedRoot, 'baseline.json');
  execFileSync(process.execPath, [auditor, '--data-root', resolvedRoot, '--write-baseline', baseline], { encoding: 'utf8', stdio: 'pipe' });

  fixture.events[0].summary = '甲在测试地发布命令并完成处置，参与者依照命令调整行动，记录保存了执行次序、行动对象、现场反馈和直接结果；乙随后核对执行记录，并将结果交还负责保管的人员。';
  await writeFixture(resolvedRoot, fixture);
  assert.throws(
    () => execFileSync(process.execPath, [auditor, '--data-root', resolvedRoot, '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => JSON.parse(error.stdout).baseline.staleApprovalCount > 0,
    '问题修复后必须同步收窄基线'
  );

  execFileSync(process.execPath, [auditor, '--data-root', resolvedRoot, '--write-baseline', baseline], { encoding: 'utf8', stdio: 'pipe' });
  fixture.events[0].summary = '甲'.repeat(20);
  await writeFixture(resolvedRoot, fixture);
  assert.throws(
    () => execFileSync(process.execPath, [auditor, '--data-root', resolvedRoot, '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => JSON.parse(error.stdout).baseline.regressions.summaryShort?.length === 1,
    '已经修复并从基线移除的问题不得在原位置复发'
  );
} finally { await rm(resolvedRoot, { recursive: true, force: true }); }

const fingerprintRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-content-'));
try {
  const fixture = clone(baseFixture());
  fixture.events[0].summary += '由此可见此事具有重要意义。';
  fixture.people['7000001'].processActions = [];
  await writeFixture(fingerprintRoot, fixture);
  const baseline = path.join(fingerprintRoot, 'baseline.json');
  execFileSync(process.execPath, [auditor, '--data-root', fingerprintRoot, '--write-baseline', baseline], { encoding: 'utf8', stdio: 'pipe' });

  fixture.events[0].summary = `${baseFixture().events[0].summary}这说明此事具有重要意义。`;
  fixture.processes['3000001'].subevents[0].actorActions[0].action = '改写后的同位置行动。';
  await writeFixture(fingerprintRoot, fixture);
  assert.throws(
    () => execFileSync(process.execPath, [auditor, '--data-root', fingerprintRoot, '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
    (error) => {
      const result = JSON.parse(error.stdout).baseline;
      return result.measurementChanges.bannedSummary?.length === 1
        && result.measurementChanges.personActionProjection?.length === 1;
    },
    '同一问题位置改写正文或投影关系时必须因内容指纹变化而失败'
  );
} finally { await rm(fingerprintRoot, { recursive: true, force: true }); }

const baselineBindingRoot = await mkdtemp(path.join(os.tmpdir(), 'hsa-content-'));
try {
  const fixture = clone(baseFixture());
  await writeFixture(baselineBindingRoot, fixture);
  const baseline = path.join(baselineBindingRoot, 'baseline.json');
  execFileSync(process.execPath, [auditor, '--data-root', baselineBindingRoot, '--write-baseline', baseline], { encoding: 'utf8', stdio: 'pipe' });
  const approved = JSON.parse(await readFile(baseline, 'utf8'));
  for (const [field, value] of [['version', '0.0.0'], ['eventCount', 2], ['subEventCount', 2]]) {
    const mismatched = clone(approved);
    mismatched.baselineFor[field] = value;
    await writeFile(baseline, JSON.stringify(mismatched));
    assert.throws(
      () => execFileSync(process.execPath, [auditor, '--data-root', baselineBindingRoot, '--baseline', baseline], { encoding: 'utf8', stdio: 'pipe' }),
      (error) => `${error.stdout}${error.stderr}`.includes('未绑定当前数据版本或数据量'),
      `基线 ${field} 不匹配时必须失败`
    );
  }
} finally { await rm(baselineBindingRoot, { recursive: true, force: true }); }

console.log('event contract regressions: PASS');
