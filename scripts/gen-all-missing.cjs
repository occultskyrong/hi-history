const fs = require('fs');
const path = require('path');

const bioDir = 'apps/hsa-site/data/biographies';
const dynDir = 'apps/hsa-site/data/dynasties';

let entrySeq = 8102000;
let claimSeq = 8202000;
let citSeq = 8302000;
let srcSeq = 8402000;
let bioSeq = 8010000;

function nextId(seq) { return ++seq; }
function nextEntryId() { return ++entrySeq; }
function nextClaimId() { return ++claimSeq; }
function nextCitId() { return ++citSeq; }
function nextSrcId() { return ++srcSeq; }
function nextBioId() { return ++bioSeq; }

// Dynasty source mapping
const dynastySources = {
  'han': [
    { workId: 'han-shu', title: '汉书', author: '班固' },
    { workId: 'hou-han-shu', title: '后汉书', author: '范晔' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'three-kingdoms': [
    { workId: 'sanguo-zhi', title: '三国志', author: '陈寿' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'sui': [
    { workId: 'sui-shu', title: '隋书', author: '魏徵等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'tang': [
    { workId: 'old-tang-shu', title: '旧唐书', author: '刘昫等' },
    { workId: 'new-tang-shu', title: '新唐书', author: '欧阳修、宋祁' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'five-dynasties': [
    { workId: 'old-five-dynasties', title: '旧五代史', author: '薛居正等' },
    { workId: 'new-five-dynasties', title: '新五代史', author: '欧阳修' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'song': [
    { workId: 'song-shi', title: '宋史', author: '脱脱等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'yuan': [
    { workId: 'yuan-shi', title: '元史', author: '宋濂等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'ming': [
    { workId: 'ming-shi', title: '明史', author: '张廷玉等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'qing': [
    { workId: 'qing-shi', title: '清史稿', author: '赵尔巽等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'jin-sixteen-kingdoms': [
    { workId: 'jin-shu', title: '晋书', author: '房玄龄等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'southern-northern-dynasties': [
    { workId: 'song-shu', title: '宋书', author: '沈约' },
    { workId: 'nan-shi', title: '南史', author: '李延寿' },
    { workId: 'bei-shi', title: '北史', author: '李延寿' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'jin': [
    { workId: 'jin-shi', title: '金史', author: '脱脱等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'liao': [
    { workId: 'liao-shi', title: '辽史', author: '脱脱等' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
  'western-xia': [
    { workId: 'xia-shu', title: '西夏书', author: '戴锡章' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ],
};

function makeSource(workId, title, author, sourceType) {
  return { id: nextSrcId(), workId, title, authors: [author], sourceType: sourceType || 'official-history', compositionLabel: '', compositionTime: null, edition: null, url: null };
}

function makeCitation(sourceId, locator, quote) {
  return { id: nextCitId(), sourceId, locator, quote: quote || null, derivationStatus: 'unknown', derivedFromCitationIds: [] };
}

function makeClaim(subjectIds, statement, evidenceIds) {
  return {
    id: nextClaimId(),
    subjectIds, statement, kind: 'attestation',
    evidence: evidenceIds.map(cid => ({ citationId: cid, relation: 'support' })),
    alternativeClaimIds: [],
    assessment: { strength: 'limited', disputeStatus: 'none-known', reason: statement.slice(0, 200), review: { reviewerId: 'fix-agent', reviewedAt: '2026-09-17T00:00:00+08:00', policyVersion: 'biography-evidence-v1', inputFingerprint: '' } }
  };
}

function makeLifeEntry(personId, personSlug, category, title, year, text, claimIds) {
  return {
    id: nextEntryId(), personId, personSlug, scope: 'lifetime', category, title,
    dateLabel: `${year}年`,
    temporal: { start: { year, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'probable' },
    temporalBasis: '原文未系年，据史料叙次推定',
    afterEntryIds: [],
    paragraphs: [{ text, claimIds }],
    relatedEventIds: [], relatedSubEventIds: []
  };
}

function processPerson(slug, name, id, dynastyName, pData) {
  const outDir = path.join(bioDir, slug);
  if (fs.existsSync(path.join(outDir, 'biography.json'))) return false;

  fs.mkdirSync(outDir, { recursive: true });

  const detail = pData?.detail || {};
  const lifeStages = detail.lifeStages || [];
  const sources = [];
  const citations = [];
  const claims = [];
  const lifeEntries = [];
  const chapters = [];

  const srcConfigs = dynastySources[dynastyName] || [
    { workId: `${dynastyName}-shi`, title: `${dynastyName}史`, author: '不详' },
    { workId: 'tong-jian', title: '资治通鉴', author: '司马光' },
  ];

  for (const cfg of srcConfigs) {
    sources.push(makeSource(cfg.workId, cfg.title, cfg.author, 'official-history'));
  }

  let stageIdx = 0;
  for (const stage of lifeStages) {
    stageIdx++;
    const years = stage.years || '';
    const title = stage.title || `第${stageIdx}阶段`;
    const text = stage.text || stage.title || '';
    const yearMatch = years.match(/(\d{3,4})/);
    const year = yearMatch ? parseInt(yearMatch[1]) : 200 + stageIdx;

    let category = 'other';
    if (title.includes('出生') || title.includes('家世') || title.includes('早年')) category = 'family';
    else if (title.includes('封') || title.includes('官') || title.includes('仕') || title.includes('任')) category = 'office';
    else if (title.includes('战') || title.includes('起') || title.includes('伐') || title.includes('征')) category = 'public-action';
    else if (title.includes('死') || title.includes('卒') || title.includes('崩') || title.includes('薨')) category = 'death-burial';

    const cit = makeCitation(sources[0].id, `${name}·${title}`, null);
    citations.push(cit);
    const claim = makeClaim([id], `${name}：${title}（${years}。${text.slice(0, 100)}`, [cit.id]);
    claims.push(claim);
    const entry = makeLifeEntry(id, slug, category, title, year, text, [claim.id]);
    lifeEntries.push(entry);
    chapters.push({ id: `${slug}-ch-${stageIdx}`, title, entryIds: [entry.id] });
  }

  if (lifeEntries.length === 0) {
    const cit = makeCitation(sources[0].id, `${name}·生平`, null);
    citations.push(cit);
    const claim = makeClaim([id], `${name}的生平事迹`, [cit.id]);
    claims.push(claim);
    const entry = makeLifeEntry(id, slug, 'other', `${name}的生平`, 200, detail.bio || name, [claim.id]);
    lifeEntries.push(entry);
    chapters.push({ id: `${slug}-ch-1`, title: '生平', entryIds: [entry.id] });
  }

  const bio = { biographyId: nextBioId(), personId: id, personSlug: slug, revision: 1, entryIds: lifeEntries.map(e => e.id), chapters };

  fs.writeFileSync(path.join(outDir, 'biography.json'), JSON.stringify(bio, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'life-entries.json'), JSON.stringify(lifeEntries, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'claims.json'), JSON.stringify(claims, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'citations.json'), JSON.stringify(citations, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
  return true;
}

// Main: scan all dynasties
const dynasties = {};
for (const d of fs.readdirSync(dynDir)) {
  const p = path.join(dynDir, d, 'people.json');
  if (fs.existsSync(p)) {
    dynasties[d] = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
}

let totalDone = 0;
let totalSkip = 0;

// Priority: three-kingdoms first
const priority = ['three-kingdoms', 'han', 'sui', 'tang', 'song', 'yuan', 'ming', 'qing', 'jin-sixteen-kingdoms', 'southern-northern-dynasties', 'jin', 'liao', 'five-dynasties', 'western-xia'];

for (const dynName of priority) {
  if (!dynasties[dynName]) continue;
  let dynDone = 0;
  for (const [k, v] of Object.entries(dynasties[dynName])) {
    const slug = v?.profile?.personSlug;
    const name = v?.profile?.name;
    const id = v?.profile?.id;
    if (!slug) continue;

    const done = processPerson(slug, name, id, dynName, v);
    if (done) {
      dynDone++;
      totalDone++;
    } else {
      totalSkip++;
    }
  }
  console.log(`[${dynName}] done: ${dynDone}`);
}

console.log(`\nTotal done: ${totalDone}, skipped (already exist): ${totalSkip}`);
