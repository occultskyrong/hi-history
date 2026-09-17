#!/usr/bin/env node
// 生成「人物传记整理」的权威人物表与按朝代执行清单。
//
// 数据模型（本次修正的重点）：
//   **一人一个 canonicalId，朝代是多对多绑定**。
//   同一个人在 qin 与 han 两个分片各有一条记录、各有一个 personId，这是同一人的两条
//   绑定关系，不是两个人。本脚本把它们合成一个 canonical person，canonicalId 取代表
//   记录的整型主键，其余记录进 aliasIds，所有绑定朝代进 dynasties[]。
//
// 输入：data/dynasties/*/people.json、data/biographies/index.json、data/biographies/ 目录
// 输出：docs/传记任务清单/
//   canonical-people.json   权威人物表（一人一条，含 dynasties / aliasIds）
//   index.md                总览与用法
//   by-dynasty/<slug>.json  该朝代待办清单（按 canonicalId）
//   batch/<序号>-<slug>-p<N>.json  执行分片
//   prompts/<id>.md         每个分片可直接粘贴的 prompt
//   all-pending.json / done.json / review.json
//
// 用法（仓库根目录）：node apps/hsa-site/scripts/build-biography-task-lists.mjs

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DYN_DIR = path.join(ROOT, 'data/dynasties');
const BIO_DIR = path.join(ROOT, 'data/biographies');
const OUT_DIR = path.join(ROOT, 'docs/传记任务清单');

const CHUNK = 60; // 每个执行分片的人数上限

// 已知脏数据 / 规则抓不到的个案：personId -> 说明。发现新的在下面加一行。
const KNOWN_ISSUES = {
  7000665: '「王基督」疑为「王基」（7000664）的脏数据：两条 lifespan 与 lifeStages 完全相同、同出「毌丘俭文钦起兵」事件。建议跳过本条。',
};

// 纯帝号 → 本名。只在数据里找不到「封号+姓名」复合写法时才用得上。
// 例：数据里既有「辽圣宗」也有「辽圣宗耶律隆绪」，可自动推得；而「光武帝」没有复合写法，只能查表。
const ALIAS = {
  光武帝: '刘秀', 汉光武帝: '刘秀', 汉武帝: '刘彻', 汉高帝: '刘邦', 汉高祖: '刘邦',
  汉惠帝: '刘盈', 汉文帝: '刘恒', 汉景帝: '刘启', 汉昭帝: '刘弗陵', 汉宣帝: '刘询',
  汉元帝: '刘奭', 汉成帝: '刘骜', 汉哀帝: '刘欣', 汉平帝: '刘衎', 汉孺子: '刘婴',
  汉明帝: '刘庄', 汉章帝: '刘炟', 汉和帝: '刘肇', 汉殇帝: '刘隆', 汉安帝: '刘祜',
  汉顺帝: '刘保', 汉冲帝: '刘炳', 汉质帝: '刘缵', 汉桓帝: '刘志', 汉灵帝: '刘宏',
  汉少帝: '刘辩', 汉献帝: '刘协',
  魏文帝: '曹丕', 魏明帝: '曹叡', 魏齐王: '曹芳', 魏高贵乡公: '曹髦', 魏元帝: '曹奂',
  晋武帝: '司马炎', 晋惠帝: '司马衷', 晋怀帝: '司马炽', 晋愍帝: '司马邺', 晋元帝: '司马睿',
  晋明帝: '司马绍', 晋成帝: '司马衍', 晋孝武帝: '司马曜', 晋安帝: '司马德宗',
  隋文帝: '杨坚', 隋炀帝: '杨广',
  唐高祖: '李渊', 唐太宗: '李世民', 唐高宗: '李治', 唐中宗: '李显', 唐睿宗: '李旦',
  唐玄宗: '李隆基', 唐肃宗: '李亨', 唐代宗: '李豫', 唐德宗: '李适', 唐顺宗: '李诵',
  唐宪宗: '李纯', 唐穆宗: '李恒', 唐文宗: '李昂', 唐武宗: '李炎', 唐宣宗: '李忱',
  唐懿宗: '李漼', 唐僖宗: '李儇', 唐昭宗: '李晔', 唐哀帝: '李柷',
  宋太祖: '赵匡胤', 宋太宗: '赵光义', 宋真宗: '赵恒', 宋仁宗: '赵祯', 宋英宗: '赵曙',
  宋神宗: '赵顼', 宋哲宗: '赵煦', 宋徽宗: '赵佶', 宋钦宗: '赵桓', 宋高宗: '赵构',
  宋孝宗: '赵昚', 宋光宗: '赵惇', 宋宁宗: '赵扩', 宋理宗: '赵昀', 宋度宗: '赵禥',
  辽太祖: '耶律阿保机', 辽太宗: '耶律德光', 辽世宗: '耶律阮', 辽穆宗: '耶律璟',
  辽景宗: '耶律贤', 辽圣宗: '耶律隆绪', 辽兴宗: '耶律宗真', 辽道宗: '耶律洪基',
  辽天祚帝: '耶律延禧',
  金太祖: '完颜阿骨打', 金太宗: '完颜晟', 金熙宗: '完颜亶', 金海陵王: '完颜亮',
  金世宗: '完颜雍', 金章宗: '完颜璟', 金卫绍王: '完颜永济', 金宣宗: '完颜珣',
  金哀宗: '完颜守绪',
  西夏景宗: '李元昊', 西夏仁宗: '李仁孝', 夏末帝: '李睍',
  元太祖: '铁木真', 成吉思汗: '铁木真', 元世祖: '忽必烈', 元成宗: '铁穆耳',
  元仁宗: '爱育黎拔力八达', 元顺帝: '妥懽帖睦尔',
  明太祖: '朱元璋', 明成祖: '朱棣', 明仁宗: '朱高炽', 明宣宗: '朱瞻基',
  明英宗: '朱祁镇', 明代宗: '朱祁钰', 明宪宗: '朱见深', 明孝宗: '朱祐樘',
  明武宗: '朱厚照', 明世宗: '朱厚熜', 明穆宗: '朱载坖', 明神宗: '朱翊钧',
  明光宗: '朱常洛', 明熹宗: '朱由校', 明思宗: '朱由检', 崇祯帝: '朱由检',
  顺治帝: '福临', 康熙帝: '玄烨', 康熙: '玄烨', 雍正帝: '胤禛', 雍正: '胤禛',
  乾隆帝: '弘历', 乾隆: '弘历', 嘉庆帝: '颙琰', 嘉庆: '颙琰', 道光帝: '旻宁',
  咸丰帝: '奕詝', 咸丰: '奕詝', 同治帝: '载淳', 光绪帝: '载湉', 光绪: '载湉',
  宣统帝: '溥仪', 慈禧太后: '叶赫那拉·慈禧', 慈禧: '叶赫那拉·慈禧',
  秦庄襄王: '嬴子楚', 秦始皇: '嬴政', 秦二世: '胡亥',
  周武王: '姬发', 周成王: '姬诵', 周平王: '姬宜臼', 周幽王: '姬宫湦', 周厉王: '姬胡',
  汉武帝刘彻: '刘彻',
};

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// ---------- 1. 朝代元数据 ----------
const manifest = readJson(path.join(DYN_DIR, 'manifest.json'));
const dynastyById = new Map(manifest.dynasties.map((d) => [d.id, d]));

// ---------- 2. 全量记录 ----------
const rows = [];
for (const dir of fs.readdirSync(DYN_DIR)) {
  const peopleFile = path.join(DYN_DIR, dir, 'people.json');
  if (!fs.statSync(path.join(DYN_DIR, dir)).isDirectory() || !fs.existsSync(peopleFile)) continue;
  const shard = readJson(peopleFile);
  for (const entry of Object.values(shard)) {
    const p = entry.profile || {};
    const d = dynastyById.get(p.dynastyId);
    rows.push({
      personId: p.id,
      name: p.name,
      slug: p.personSlug,
      dynasty: dir,
      dynastySlug: d ? d.slug : dir,
      dynastyName: d ? d.name : (p.period || dir),
      dynastyYears: d ? d.years : '',
      identity: p.identity || '',
      period: p.period || '',
      lifespan: (entry.detail && entry.detail.lifespan) || '',
      years: yearRange((entry.detail && entry.detail.lifespan) || ''),
    });
  }
}

// 从 lifespan 字符串里取活动年份区间。支持「885—926」「史料活动期：908—926」「前5—57」「206BC」。
// 返回 {min,max} 或 null（写的是"生年不详"）。
function yearRange(s) {
  if (!s) return null;
  const t = s.replace(/前(\d+)/g, '-$1').replace(/(\d+)BC/gi, '-$1');
  const nums = [...t.matchAll(/-?\d{1,4}/g)].map((m) => Number(m[0])).filter((n) => Math.abs(n) < 3000);
  if (!nums.length) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}
// lifespan 里多数是「史料活动期：982」这种单点年份，而不是生卒年，所以两条记录的区间常常
// 互不相交却确是同一人。给 100 年容差：同一朝代内同名且活动年代相差不到 100 年，按同一人处理。
const SAME_PERSON_TOLERANCE = 100;
const rangesOverlap = (a, b) => {
  if (!a || !b) return true; // 有一侧年代不详，不据此否定
  if (a.min <= b.max && b.min <= a.max) return true;
  const gap = Math.max(a.min - b.max, b.min - a.max);
  return gap <= SAME_PERSON_TOLERANCE;
};

// ---------- 3. 已完成 ----------
const index = readJson(path.join(BIO_DIR, 'index.json'));
const registered = new Set((index.items || []).map((item) => `${item.personId}|${item.path}`));
const REQUIRED_BIOGRAPHY_FILES = ['biography.json', 'life-entries.json', 'claims.json', 'citations.json', 'sources.json'];
const existingDirs = new Set(
  fs.readdirSync(BIO_DIR).filter((n) => n !== 'index.json' && fs.statSync(path.join(BIO_DIR, n)).isDirectory()),
);
const completeDirectory = (slug) => existingDirs.has(slug) && REQUIRED_BIOGRAPHY_FILES.every((file) =>
  fs.existsSync(path.join(BIO_DIR, slug, file)) && fs.statSync(path.join(BIO_DIR, slug, file)).isFile());
const isDone = (r) => registered.has(`${r.personId}|biographies/${r.slug}/biography.json`) && completeDirectory(r.slug);
const incompleteBiographyDirs = [...existingDirs].filter((slug) => !completeDirectory(slug));

// ---------- 4. 名称规范化：把「封号+姓名」还原成历史人名 ----------
const STATES = ['东晋', '西晋', '北魏', '东魏', '西魏', '北齐', '北周', '后周', '后唐', '后晋', '后汉',
  '前蜀', '后蜀', '南唐', '南汉', '北汉', '西夏', '前秦', '后秦', '后赵', '成汉', '前凉', '后梁', '南宋', '北宋',
  '辽', '金', '夏', '商', '周', '秦', '汉', '魏', '蜀', '吴', '晋', '隋', '唐', '宋', '元', '明', '清',
  '陈', '梁', '齐', '燕', '赵', '楚', '闽'];
const TITLES = ['皇帝', '太皇太后', '皇太后', '太后', '太子', '公主', '皇后', '可汗', '单于',
  '帝', '王', '祖', '宗', '汗', '后', '妃', '公', '侯', '君'];
const TITCHARS = '皇帝王祖宗汗后妃公侯君太子女主世';
const FRONT = /^[\u4e00-\u9fa5]{1,3}(祖|宗|王|公|侯|君|帝|汗|世|太后|太子|公主)/;
const PURE_TITLE = /^[\u4e00-\u9fa5]{0,3}(皇帝|帝|王|祖|宗|汗|太后|太子|公主|后|公|侯|君)$/;
const HONOR_BLOCK = /^[\u4e00-\u9fa5]{1,3}(祖|宗|王|公|侯|君|帝|汗|世|太后|太子|公主)$/;
const BARE_TITLE = /^[\u4e00-\u9fa5]{1,2}(王|公|侯|帝|祖|宗|君|汗)$/;

const LEAD_TITLE = /^[祖宗王公侯君帝汗]/;
// 只剥前置部分（国号 + 前置封号/庙号块），不动尾部。用于「孟尝君田文」→「田文」这类复合写法。
// 注意：绝不剥名字开头的单字（那是姓氏，如王导、王安石），单字封号只在国号已被剥掉后才可能成立。
function stripLeading(name) {
  let s = name;
  let strippedState = false;
  for (;;) {
    const before = s;
    for (const st of STATES) {
      if (!s.startsWith(st) || s.length - st.length < 2) continue;
      const rest = s.slice(st.length);
      if (FRONT.test(rest) || LEAD_TITLE.test(rest)) { s = rest; strippedState = true; }
      break;
    }
    const m = s.match(FRONT);
    if (m && s.length - m[0].length >= 2) s = s.slice(m[0].length);
    if (strippedState && LEAD_TITLE.test(s) && s.length - 1 >= 2) s = s.slice(1);
    if (s === before) break;
  }
  return s;
}
// 反复剥离：国号前缀 → 尾部尊号 → 前置封号/庙号块。返回稳定的核心与是否动过。
// 关键护栏：只有剥离后仍带尊号痕迹才剥，否则「魏无忌」的姓氏会被当成国号、「周昭王/燕昭王」
// 会失去区分国号。
function stripName(name) {
  let s = name;
  let changed = false;
  for (;;) {
    const before = s;
    for (const st of STATES) {
      if (!s.startsWith(st) || s.length - st.length < 2) continue;
      const rest = s.slice(st.length);
      if (FRONT.test(rest) || LEAD_TITLE.test(rest) || TITLES.some((t) => rest.endsWith(t))) {
        s = rest;
        changed = true;
      }
      break;
    }
    for (const ti of TITLES) {
      if (s.endsWith(ti) && s.length - ti.length >= 2) { s = s.slice(0, -ti.length); changed = true; break; }
    }
    if (BARE_TITLE.test(s)) return { core: name, changed: false }; // 裸谥号：国号是区分依据，不剥
    const m = s.match(FRONT);
    if (m && s.length - m[0].length >= 2) { s = s.slice(m[0].length); changed = true; }
    if (s === before) break;
  }
  if (s.length < 2) return { core: name, changed: false };
  return { core: s, changed };
}
const looksDecorated = (name) => {
  const { core, changed } = stripName(name);
  return changed && core !== name;
};
const isHonorificDiff = (s) =>
  [...s].every((c) => TITCHARS.includes(c) || STATES.some((st) => st.includes(c))) ||
  HONOR_BLOCK.test(s);

// ---------- 5. 并查集：把同一人的多条记录并成一个 canonical person ----------
const parent = rows.map((_, i) => i);
const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
const reason = rows.map(() => new Set());

// (a) 完全同名 —— 跨分片也算（同一人被绑到多个朝代）
const byName = new Map();
rows.forEach((r, i) => { if (!byName.has(r.name)) byName.set(r.name, []); byName.get(r.name).push(i); });
for (const [name, arr] of byName) {
  if (arr.length < 2) continue;
  const dyns = new Set(arr.map((i) => rows[i].dynasty));
  for (let i = 1; i < arr.length; i++) {
    union(arr[0], arr[i]);
    reason[arr[i]].add(dyns.size > 1 ? '同名 · 跨分片绑定' : '同名 · 同分片重复登记');
  }
}
// (b) 姓名互相包含且差异只含尊号成分
for (let x = 0; x < rows.length; x++) {
  for (let y = x + 1; y < rows.length; y++) {
    const A = rows[x], B = rows[y];
    if (A.dynasty !== B.dynasty || A.name === B.name) continue;
    let sh = null, diff = null;
    if (A.name.includes(B.name)) { sh = B.name; diff = A.name.replace(B.name, ''); }
    else if (B.name.includes(A.name)) { sh = A.name; diff = B.name.replace(A.name, ''); }
    else continue;
    if (!diff) continue;
    if (isHonorificDiff(diff) || PURE_TITLE.test(sh)) {
      union(x, y);
      reason[find(x)].add(`尊号写法：${A.name} / ${B.name}`);
    }
  }
}
// (c) 「封号+姓名」与「姓名」写法互指（辽圣宗耶律隆绪 ↔ 耶律隆绪）
const stripped = rows.map((r) => stripName(r.name));
const byCore = new Map();
rows.forEach((r, i) => {
  const key = r.dynasty + ' ' + stripped[i].core;
  if (!byCore.has(key)) byCore.set(key, []);
  byCore.get(key).push(i);
});
for (const arr of byCore.values()) {
  if (arr.length < 2) continue;
  for (let i = 1; i < arr.length; i++) {
    union(arr[0], arr[i]);
    reason[find(arr[i])].add('封号/姓名同指');
  }
}

// ---------- 6. 定 canonicalName：严格取历史人名 ----------
const compMembers = new Map();
rows.forEach((r, i) => {
  const k = find(i);
  if (!compMembers.has(k)) compMembers.set(k, []);
  compMembers.get(k).push(i);
});

// 先用「复合写法 → 本名」在数据内部自查：辽圣宗 ← 辽圣宗耶律隆绪
const compoundHint = new Map();
for (const r of rows) {
  const { core, changed } = stripName(r.name);
  if (!changed) continue;
  const prefixTitle = r.name.slice(0, r.name.lastIndexOf(core));
  if (prefixTitle && core.length >= 2 && core.length <= 6) compoundHint.set(prefixTitle, core);
}

const stateBare = (raw) => {
  const st = STATES.find((x) => raw.startsWith(x) && raw.length - x.length >= 2);
  return st ? raw.slice(st.length) : null;
};
function pickCanonicalName(members) {
  const names = members.map((i) => rows[i].name);
  // 1) 别名表优先：哪怕库里同时存在「汉武帝」和「刘彻」，也应统一到本名
  for (const nm of names) {
    if (ALIAS[nm]) return { name: ALIAS[nm], how: 'alias' };
    const bare = stateBare(nm);
    if (bare && ALIAS[bare]) return { name: ALIAS[bare], how: 'alias' };
  }
  // 2) 库里已有干净人名（不含尊号装饰）
  const clean = members.filter((i) => !looksDecorated(rows[i].name));
  if (clean.length) {
    clean.sort((a, b) => {
      const ra = [isTpl(rows[a].identity) ? 1 : 0, rows[a].personId];
      const rb = [isTpl(rows[b].identity) ? 1 : 0, rows[b].personId];
      return ra[0] - rb[0] || ra[1] - rb[1];
    });
    return { name: rows[clean[0]].name, how: 'data' };
  }
  // 3) 纯尊号：先用库里的复合写法反推（辽圣宗 ← 辽圣宗耶律隆绪）
  for (const nm of names) {
    if (compoundHint.has(nm)) return { name: compoundHint.get(nm), how: 'hint' };
    const bare = stateBare(nm);
    if (bare && compoundHint.has(bare)) return { name: compoundHint.get(bare), how: 'hint' };
  }
  // 4) 复合写法里嵌着本名（孟尝君田文 → 田文）。要求剥掉的确实是个封号块且剩下 2–4 字人名，
  //    否则「郑庄公」「周公旦」「赵武灵王」这类标准历史称谓会被改坏。
  for (const nm of names) {
    const core = stripLeading(nm);
    const removed = nm.length - core.length;
    if (core === nm || removed < 2) continue;
    if (core.length < 2 || core.length > 4) continue;
    // 剥完仍以尊号结尾说明没剥干净（北魏太武帝 → 太武帝），放弃，保留原写法
    if (TITLES.some((t) => core.endsWith(t))) continue;
    return { name: core, how: 'stripped' };
  }
  return { name: rows[members[0]].name, how: 'unresolved' };
}
const isTpl = (s) => !s || /政治、军事或社会事件参与者$/.test(s);

// (d) canonicalName 相同再并一轮
const canonicalOf = new Map();
for (const [k, members] of compMembers) canonicalOf.set(k, pickCanonicalName(members));
const nameToComp = new Map();
for (const [k, info] of canonicalOf) {
  if (info.how === 'unresolved') continue;
  if (!nameToComp.has(info.name)) nameToComp.set(info.name, []);
  nameToComp.get(info.name).push(k);
}
for (const arr of nameToComp.values()) {
  if (arr.length < 2) continue;
  for (let i = 1; i < arr.length; i++) {
    union(arr[0], arr[i]);
    canonicalOf.delete(arr[i]);
  }
}

// 重建分组
const groups = new Map();
rows.forEach((r, i) => {
  const k = find(i);
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(i);
});

// ---------- 7. 生成 canonical people ----------
const isAutoSlug = (s) => !s || /^completion-/.test(s) || /^corpus-/.test(s) || /-person-[0-9a-f]{4}$/.test(s);
const repRank = (r) => [
  isDone(r) ? 0 : 1,
  isTpl(r.identity) ? 1 : 0,
  isAutoSlug(r.slug) ? 1 : 0,
  r.personId,
];

const allRangesOverlap = (list) =>
  list.every((a) => list.every((b) => rangesOverlap(a.years, b.years)));

const canonical = [];
const review = [];
for (const [k, members] of groups) {
  const rs = members.map((i) => rows[i]);
  const sorted = [...rs].sort((a, b) => {
    const ra = repRank(a), rb = repRank(b);
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2] || ra[3] - rb[3];
  });
  const rep = sorted[0];
  const info = canonicalOf.get(k) || pickCanonicalName(members);
  const dynasties = [...new Set(rs.map((r) => r.dynasty))];
  const dynNames = [...new Set(rs.map((r) => r.dynastyName))];
  const evidence = [...new Set(members.flatMap((i) => [...(reason[i] || [])]))];
  const done = isDone(rep);
  const entry = {
    canonicalId: rep.personId,
    canonicalName: info.name,
    nameVariants: [...new Set(rs.map((r) => r.name))],
    aliasIds: sorted.slice(1).map((r) => r.personId),
    slug: rep.slug,
    dynasties,
    dynastyNames: dynNames,
    dynastyYears: rep.dynastyYears,
    identity: rep.identity,
    status: done ? 'done' : 'pending',
    nameResolvedBy: info.how,
    mergeEvidence: evidence,
  };
  canonical.push(entry);
  if (info.how === 'unresolved' && looksDecorated(rep.name)) {
    review.push({ ...entry, why: '名称仍是尊号写法，无法确定对应的历史人名' });
  } else if (evidence.some((e) => e.startsWith('同名 · 同分片')) &&
             !allRangesOverlap(members.map((i) => rows[i]))) {
    review.push({ ...entry, why: '同分片内存在同名记录，且活动年代互不重叠，可能是同名不同的人' });
  }
}

canonical.sort((a, b) => a.canonicalId - b.canonicalId);
review.sort((a, b) => a.canonicalId - b.canonicalId);
const pending = canonical.filter((c) => c.status === 'pending');
const doneList = canonical.filter((c) => c.status === 'done');

// ---------- 8. 写盘 ----------
fs.rmSync(OUT_DIR, { recursive: true, force: true });
for (const sub of ['by-dynasty', 'batch', 'prompts']) fs.mkdirSync(path.join(OUT_DIR, sub), { recursive: true });
const write = (p, data) => fs.writeFileSync(path.join(OUT_DIR, p), JSON.stringify(data, null, 2) + '\n', 'utf8');
const writeText = (p, t) => fs.writeFileSync(path.join(OUT_DIR, p), t, 'utf8');

// 归属分片：dynasties 里第一个非 shared 的朝代，作为主归属
const primaryDynasty = (c) => c.dynasties.find((d) => d !== 'shared') || c.dynasties[0];

const slim = (c) => ({
  canonicalId: c.canonicalId, canonicalName: c.canonicalName, slug: c.slug, dynasties: c.dynasties,
});
const full = (c) => ({
  canonicalId: c.canonicalId, canonicalName: c.canonicalName, nameVariants: c.nameVariants,
  aliasIds: c.aliasIds, slug: c.slug, dynasties: c.dynasties, dynastyNames: c.dynastyNames,
  identity: c.identity,
});

const summary = [];
let batchNo = 0;
const dynastyGroups = new Map();
for (const c of pending) {
  const d = primaryDynasty(c);
  if (!dynastyGroups.has(d)) dynastyGroups.set(d, []);
  dynastyGroups.get(d).push(c);
}
const dynastyOrder = manifest.dynasties.map((d) => d.slug);
const dynList = [...dynastyGroups.keys()].sort((a, b) => {
  const ia = dynastyOrder.indexOf(dynastyGroups.get(a)[0].dynasties[0]);
  const ib = dynastyOrder.indexOf(dynastyGroups.get(b)[0].dynasties[0]);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
});

for (const d of dynList) {
  const list = dynastyGroups.get(d);
  const meta = list[0];
  const mdyn = manifest.dynasties.find((x) => x.slug === d);
  const dynLabel = mdyn ? { name: mdyn.name, years: mdyn.years } : { name: meta.dynastyNames[0] || d, years: meta.dynastyYears };
  write(`by-dynasty/${d}.json`, {
    dynasty: d, dynastyName: meta.dynastyNames[0] || d, dynastyYears: meta.dynastyYears,
    count: list.length, people: list.map(full),
  });
  const parts = [];
  for (let i = 0; i < list.length; i += CHUNK) {
    const part = list.slice(i, i + CHUNK);
    const no = String(++batchNo).padStart(2, '0');
    const k = String(parts.length + 1).padStart(2, '0');
    const id = `${no}-${d}-p${k}`;
    write(`batch/${id}.json`, {
      batch: id, dynasty: d, dynastyName: dynLabel.name,
      count: part.length, people: part.map(slim),
    });
    writeText(`prompts/${id}.md`, buildPrompt(id, part, dynLabel, parts.length + 1, d));
    parts.push({ id, file: `batch/${id}.json`, prompt: `prompts/${id}.md`, count: part.length });
  }
  summary.push({
    dynasty: d,
    dynastyName: dynLabel.name,
    dynastyYears: dynLabel.years,
    pending: list.length,
    parts,
  });
}

write('canonical-people.json', {
  generatedAt: new Date().toISOString(),
  note: '一人一条。canonicalId 是权威整型主键；aliasIds 是同一人在其他分片/其他写法下的旧 id；dynasties 是多对多绑定关系。',
  counts: { sourceRecords: rows.length, canonical: canonical.length, pending: pending.length, done: doneList.length, review: review.length },
  people: canonical.map(full).map((c, i) => ({ ...c, status: canonical[i].status, evidence: canonical[i].mergeEvidence, nameResolvedBy: canonical[i].nameResolvedBy })),
});
write('all-pending.json', { total: pending.length, generatedAt: new Date().toISOString(), people: pending.map(slim) });
write('done.json', { total: doneList.length, people: doneList.map(full) });
write('review.json', {
  total: review.length,
  note: '需人工确认的条目：名称仍未还原为历史人名，或同分片内存在同名记录但不能确定是同一人。',
  people: review.map((r) => ({ ...full(r), why: r.why })),
});

function buildPrompt(id, part, meta, partIndex, metaDynasty) {
  const L = [];
  const push = (s = '') => L.push(s);
  push('你是历史人物传记批量调度器。');
  push();
  push(`本轮只跑一个分片：**${id}**（${meta.name} · 第 ${partIndex} 片 · 共 ${part.length} 人）。跑完即停，不要顺手往下接管其他分片。`);
  push();
  push('## 一、先读手册');
  push();
  push('`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。');
  push('字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。');
  push();
  push('## 二、本轮参数');
  push();
  push(`- 清单文件：\`apps/hsa-site/docs/传记任务清单/batch/${id}.json\``);
  push(`- 主归属分片：\`${metaDynasty}\`（也是 \`{dynasty}\` 占位符的默认值）`);
  push(`- 本片人数：${part.length}`);
  push(`- 隔离状态与暂存根：\`apps/hsa-site/out/biography-batches/${id}/\``);
  push('- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。');
  push();
  push('## 三、执行');
  push();
  push('1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch ' + id + '`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。');
  push('2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。');
  push('3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch ' + id + ' --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch ' + id + ' --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch ' + id + ' --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。');
  push('   pool-acquire 决策：success 才出 queue 并 claim-person；pool-capacity 不新增、不标 failed，有 running 则 wait_agent 后再 fill、无 running 则报告容量占用并安全 release batch；pool-rate-limited/pool-draining/pool-half-open 停止补位，inflight 继续，running 清空后报告公共状态并 release batch；pool-busy 是短暂协调冲突，不出队不改状态，稍后有限重试；pool-duplicate/owner mismatch 是一致性问题，停止该人物或批次。');
  push('   - `{personId}` 填清单里的 `canonicalId`——这是该人物的权威整型主键，不要再取分片里的旧 id。');
  push('   - `{dynasty}` 填清单里的 `dynasties[0]`。若该人物 `dynasties` 有**多个**值，说明他跨朝代活动，');
  push('     sub agent 需**逐个读取**每个分片的 events.json / details.json 取相关事件，不要只读第一个。');
  push('4. 调用 `wait_agent` 等待 running map 中任一 sub agent 完成（可一次收到多个），绝不等待全部。对每个完成结果依次串行检查五文件与单目录自查，随后确保释放：先确认该 agent 报告的 finally release-person 与 pool-release 结果；若均成功则不重复调用。仅在 agent 未释放/异常退出且调度器仍持有已知 token 时补偿：person 用 release-person，pool 用 pool-release（429 为 rate-limited，其他为 failed/cancelled）。`person-not-claimed` 只有在确认该 agent 已释放后才可视为已完成；否则不得掩盖未知锁，保留诊断并停止该人物。锁确认释放后，才串行写人物状态 `staged`/`failed`（含 attempt/error）、从 running map 删除；每处理一个就立即回到 fill。429 后停止补位：inflight 继续释放；冷却且 lease 排空后控制器只给一个唯一 probe。取消或未实际执行不算恢复：reserved 只可 cancelled，probe cancelled 保持 open；仅 running probe 的 success/failed 恢复，rate-limited 重开退避。完成一个立即补一个，绝不按波次等待，不得让同一 slug 同时运行。');
  push('5. 仅当 queue 为空且 running map 为空，才 claim-integration 并正式入库：锁内串行 promote（保留 staging、拒绝覆盖）→ migration → index.json → 版本 → `npm --prefix apps/hsa-site test`。成功后逐人 integrated；未全部 integrated 时 batch 不得标 integrated。');
  push('6. sub agent 无论成功失败都在 finally 执行 release-person 与 pool-release（outcome success/failed/cancelled/rate-limited），并报告两个命令输出；调度器对仍存在的 token 也只按上述确保释放逻辑处理。公共 pool open 后 running 清空时不忙轮询：报告 blockedUntil 并释放 batch 锁，下一会话或仍活跃会话到期后由唯一 probe 恢复。正式入库任一步失败：保留 staged/promoted 与 batch integration error，重试只继续入库；finally 释放本会话已知的 integration/batch token。未知/stale lock 或 lease 不自动删除，不得伪报 integrated。');
  push();
  push('## 四、本片人物清单');
  push();
  push('| # | 人物 | canonicalId | 绑定朝代 | slug |');
  push('|---:|---|---:|---|---|');
  part.forEach((c, i) => {
    const flag = KNOWN_ISSUES[c.canonicalId] ? ' ⚠' : '';
    push(`| ${i + 1} | ${c.canonicalName}${flag} | ${c.canonicalId} | ${c.dynasties.join(' + ')} | \`${c.slug}\` |`);
  });
  push();
  const issues = part.filter((c) => KNOWN_ISSUES[c.canonicalId]);
  if (issues.length) {
    push('### 本片已知疑点（⚠ 标记项）');
    push();
    for (const c of issues) push(`- **${c.canonicalName}**（${c.canonicalId}）：${KNOWN_ISSUES[c.canonicalId]}`);
    push();
  }
  push('## 五、本片特别提醒');
  push();
  if (meta.years) push(`- 朝代区间：${meta.name} ${meta.years}。`);
  const crossDyn = part.filter((c) => c.dynasties.length > 1);
  if (crossDyn.length) {
    push(`- **本片有 ${crossDyn.length} 位跨朝代人物**（「绑定朝代」列含加号）：` +
      crossDyn.slice(0, 8).map((c) => c.canonicalName).join('、') +
      (crossDyn.length > 8 ? ' 等' : '') +
      '。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。');
  }
  const bce = manifest.dynasties.find((x) => x.slug === (dynastyById.get(rows.find((r) => r.dynasty === meta.dynasty)?.dynastyId)?.slug || meta.dynasty));
  if (bce && bce.officialRange && bce.officialRange.start < 0) {
    push('- **本片涉及公元前年份**：前 206 年必须写 `-206`，**绝不能写 `206`**（差 412 年，会被校验器拦下）。只知区间写 `start.year` 与 `end.year`，precision 用 `"year"`。');
  } else {
    push('- 留意跨朝代人物的实际年份，别被分片名带偏。');
  }
  push('- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。');
  push('- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。');
  push('- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。');
  push('- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。');
  push();
  push('## 六、完成后汇报');
  push();
  push('- 本片处理了哪些人物（name + canonicalId）');
  push(`- 进度：已完成 X/${part.length}`);
  push('- 本片耗时');
  push('- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目');
  push();
  return L.join('\n');
}

// ---------- 9. index.md ----------
const md = [];
md.push('# 人物传记整理 · 权威人物表与执行清单');
md.push('');
md.push(`> 由 \`scripts/build-biography-task-lists.mjs\` 生成，数据快照：${new Date().toISOString()}`);
md.push('');
md.push('## 数据模型');
md.push('');
md.push('**一人一个 `canonicalId`，朝代是多对多绑定。** 同一个人在秦朝和汉朝各有一条记录、各有一个 `personId`，');
md.push('这是同一人的两条绑定关系，不是两个人。`canonical-people.json` 里每条包含：');
md.push('');
md.push('| 字段 | 含义 |');
md.push('|---|---|');
md.push('| `canonicalId` | 权威整型主键，产出传记时填 `personId` |');
md.push('| `canonicalName` | 还原后的历史人名（如「柴荣」，不是「周世宗柴荣」） |');
md.push('| `nameVariants` | 库里出现过的所有写法 |');
md.push('| `aliasIds` | 同一人在其他分片/写法下的旧 id，已并入 canonicalId |');
md.push('| `dynasties` | 绑定的朝代分片，可能多个 |');
md.push('');
md.push(`源记录 ${rows.length} 条 → 权威人物 ${canonical.length} 人：待办 ${pending.length} / 已完成 ${doneList.length} / 待确认 ${review.length}。`);
md.push('');
md.push('## 用法');
md.push('');
md.push('1. 在「执行分片」列点开某个分片的 **prompt** 链接 → 整份文本复制 → 粘贴到一个新对话里直接开跑。');
md.push('2. 也可以直接说：`基于 apps/hsa-site/docs/人物传记整理-agent-prompt.md，开始抓取 <batch> 批次的数据。` 文档与 batch 合法时不再追问，直接领取批次并启动。');
md.push('3. 一个对话只跑一个分片（≤60 人）；目标池容量为 5：公共 pool 对所有 batch 合计原子限额 5，平台可用槽位少于 5 时占满全部可用槽位并动态补位，完成一个立即补一个。429 后停止补位，inflight 继续收尾；冷却且 lease 排空后仅唯一 probe 可恢复。');
md.push('4. 收尾仍按手册统一执行：迁移 → 登记 index.json → bump 版本 → 门禁。');
md.push('');
md.push('## 清单总览');
md.push('');
md.push('| 朝代 | 待办 | 执行分片（点 prompt 直接开跑） |');
md.push('|---|---:|---|');
for (const s of summary) {
  const links = s.parts.map((p) => `[${p.id}](./${p.prompt})（${p.count}）`).join('<br>');
  md.push(`| ${s.dynastyName} \`${s.dynasty}\` | ${s.pending} | ${links} |`);
}
md.push(`| **合计** | **${pending.length}** | ${batchNo} 个分片 |`);
md.push('');
md.push('## 需要注意');
md.push('');
md.push(`- **待确认**（${review.length} 条，见 \`review.json\`）：名称仍未还原成历史人名，或同分片内存在同名记录但不能确定是否同一人。`);
md.push(`- **已完成**（${doneList.length} 条，见 \`done.json\`）：必须同时已登记 index.json 且五个文件齐全；未登记或残缺目录不会被静默视为完成。`);
if (incompleteBiographyDirs.length) md.push(`- **生成告警**：发现 ${incompleteBiographyDirs.length} 个残缺传记目录未计入完成：${incompleteBiographyDirs.map((slug) => `\`${slug}\``).join('、')}。`);
md.push('- 直接执行 prompt 会先原子 claim batch；每批 state 与暂存均隔离在 `apps/hsa-site/out/biography-batches/<batch>/`，共享正式写入须取得 global integration lock。');
md.push('');
writeText('index.md', md.join('\n'));

console.log(`源记录 ${rows.length} → 权威人物 ${canonical.length}（待办 ${pending.length} / 已完成 ${doneList.length} / 待确认 ${review.length}）· ${batchNo} 个分片`);
for (const s of summary) console.log(`  ${s.dynastyName.padEnd(8)} ${s.dynasty.padEnd(28)} ${String(s.pending).padStart(4)} 人  分片 ${s.parts.length}`);
const unresolved = canonical.filter((c) => c.nameResolvedBy === 'unresolved').length;
console.log(`名称已还原 ${canonical.length - unresolved} / 仍是尊号写法 ${unresolved}`);
if (incompleteBiographyDirs.length) console.warn(`生成告警：残缺传记目录未计入完成：${incompleteBiographyDirs.join(', ')}`);
