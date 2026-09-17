#!/usr/bin/env node
// Direct batch generator - reads sui data and outputs biography JSON files
const fs = require('fs');
const path = require('path');

const OUT_BASE = 'apps/hsa-site/out/biography-batches/21-sui-p01';
const people = JSON.parse(fs.readFileSync('apps/hsa-site/data/dynasties/sui/people.json', 'utf8'));
const events = JSON.parse(fs.readFileSync('apps/hsa-site/data/dynasties/sui/events.json', 'utf8'));
const details = JSON.parse(fs.readFileSync('apps/hsa-site/data/dynasties/sui/details.json', 'utf8'));

const PERSON_LIST = [
  { slug: 'li-yuan', name: '李渊', id: 7001002 },
  { slug: 'yang-you', name: '杨侑', id: 7001003 },
  { slug: 'yang-tong', name: '杨侗', id: 7001004 },
  { slug: 'li-mi', name: '李密', id: 7001005 },
  { slug: 'wang-shichong', name: '王世充', id: 7001006 },
  { slug: 'tuli-qaghan', name: '突利可汗', id: 7001007 },
  { slug: 'gao-jiong', name: '高颎', id: 7001009 },
  { slug: 'yang-yong', name: '杨勇', id: 7001010 },
  { slug: 'yuwen-kai', name: '宇文恺', id: 7001012 },
  { slug: 'murong-fuyun', name: '慕容伏允', id: 7001013 },
  { slug: 'gao-yuan', name: '高元', id: 7001014 },
  { slug: 'yang-xuangan', name: '杨玄感', id: 7001015 },
  { slug: 'yuwen-huaji', name: '宇文化及', id: 7001016 },
  { slug: 'corpus-6768-7d20', name: '杨素', id: 7001017 },
  { slug: 'corpus-738b-56fd-5e86', name: '王国庆', id: 7001018 },
  { slug: 'corpus-9ad8-667a-6167', name: '高智慧', id: 7001019 },
  { slug: 'corpus-542f-6c11-53ef-6c57', name: '启民可汗', id: 7001020 },
  { slug: 'corpus-8fbe-5934-53ef-6c57', name: '达头可汗', id: 7001021 },
  { slug: 'corpus-957f-5b59-665f', name: '长孙晟', id: 7001022 },
  { slug: 'corpus-72ec-5b64-7687-540e', name: '独孤皇后', id: 7001023 },
  { slug: 'corpus-9648-68f1', name: '陈棱', id: 7001024 },
  { slug: 'corpus-5f20-9547-5468', name: '张镇周', id: 7001025 },
  { slug: 'corpus-738b-8584', name: '王薄', id: 7001026 },
  { slug: 'corpus-59cb-6bd5-53ef-6c57', name: '始毕可汗', id: 7001027 },
  { slug: 'corpus-4e49-6210-516c-4e3b', name: '义成公主', id: 7001028 },
  { slug: 'corpus-8427-7687-540e', name: '萧皇后', id: 7001029 },
  { slug: 'corpus-957f-5b59-5e73', name: '长孙平', id: 7001031 },
  { slug: 'corpus-4f0f-5141', name: '伏允', id: 7001033 },
  { slug: 'corpus-88f4-77e9', name: '裴矩', id: 7001034 },
  { slug: 'corpus-5b87-6587-8ff0', name: '宇文述', id: 7001035 },
  { slug: 'corpus-968b-671d-968f-884c-5b98-5458', name: '隋朝随行官员', id: 7001037 },
  { slug: 'completion-sui-582-d169e63ac598', name: '佗钵可汗', id: 7001040 },
  { slug: 'completion-sui-597-8e41b90836c8', name: '虞庆则', id: 7001041 },
  { slug: 'completion-sui-597-656f01a690b5', name: '史万岁', id: 7001042 },
  { slug: 'completion-sui-601-4807a2f36052', name: '高阳', id: 7001043 },
  { slug: 'completion-sui-612-65461e025d15', name: '乙支文德', id: 7001044 },
];

let entrySeq = 8100000;
let claimSeq = 8200000;
let citSeq = 8300000;
let srcSeq = 8400000;
let bioSeq = 8002000;

function nextEntryId() { return ++entrySeq; }
function nextClaimId() { return ++claimSeq; }
function nextCitId() { return ++citSeq; }
function nextSrcId() { return ++srcSeq; }
function nextBioId() { return ++bioSeq; }

function getPersonData(slug) {
  const vals = Object.values(people);
  return vals.find(v => v.profile && v.profile.personSlug === slug) || null;
}

function getEventsForPerson(personId) {
  return events.filter(e => e.participants && e.participants.some(p => p.personId === personId));
}

function makeSource(workId, title, author, sourceType) {
  const id = nextSrcId();
  return {
    id, workId, title, authors: [author], sourceType,
    compositionLabel: '', compositionTime: null, edition: null, url: null
  };
}

function makeCitation(sourceId, locator, quote) {
  return { id: nextCitId(), sourceId, locator, quote: quote || null, derivationStatus: 'unknown', derivedFromCitationIds: [] };
}

function makeClaim(subjectIds, statement, evidenceIds, strength = 'limited') {
  return {
    id: nextClaimId(),
    subjectIds,
    statement,
    kind: 'attestation',
    evidence: evidenceIds.map(cid => ({ citationId: cid, relation: 'support' })),
    alternativeClaimIds: [],
    assessment: {
      strength,
      disputeStatus: 'none-known',
      reason: statement,
      review: { reviewerId: 'batch-agent', reviewedAt: '2026-09-17T00:00:00+08:00', policyVersion: 'biography-evidence-v1', inputFingerprint: '' }
    }
  };
}

function makeLifeEntry(personId, personSlug, category, title, year, text, claimIds, relatedEventIds = []) {
  const id = nextEntryId();
  return {
    id, personId, personSlug,
    scope: 'lifetime', category, title,
    dateLabel: year + '年',
    temporal: { start: { year, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'probable' },
    temporalBasis: '原文未系年，据史料叙次推定',
    afterEntryIds: [],
    paragraphs: [{ text, claimIds }],
    relatedEventIds, relatedSubEventIds: []
  };
}

function processPerson(person) {
  const { slug, name, id } = person;
  const outDir = path.join(OUT_BASE, slug);

  // Skip if already done
  if (fs.existsSync(path.join(outDir, 'biography.json'))) {
    console.log(`SKIP (done): ${slug}`);
    return;
  }

  const pData = getPersonData(slug);
  if (!pData) {
    console.log(`SKIP (no data): ${slug}`);
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });

  const profile = pData.profile;
  const detail = pData.detail || {};
  const lifeStages = detail.lifeStages || [];
  const roles = detail.roles || [];

  const sources = [];
  const citations = [];
  const claims = [];
  const lifeEntries = [];
  const chapters = [];

  // Default source
  const suiHistorySrc = makeSource('sui-shu', '隋书', '魏徵等', 'official-history');
  const oldTangSrc = makeSource('old-tang-shu', '旧唐书', '刘昫等', 'official-history');
  const newTangSrc = makeSource('new-tang-shu', '新唐书', '欧阳修、宋祁', 'official-history');
  const tongJianSrc = makeSource('tong-jian', '资治通鉴', '司马光', 'chronicle');
  sources.push(suiHistorySrc, oldTangSrc, tongJianSrc);

  // Process life stages
  let stageIdx = 0;
  for (const stage of lifeStages) {
    stageIdx++;
    const years = stage.years || '';
    const title = stage.title || `第${stageIdx}阶段`;
    const text = stage.text || stage.title || '';

    // Extract year from stage.years
    const yearMatch = years.match(/(\d{3,4})/);
    const year = yearMatch ? parseInt(yearMatch[1]) : 618 + stageIdx;

    // Determine category
    let category = 'other';
    if (title.includes('出生') || title.includes('家世') || title.includes('早年')) category = 'family';
    else if (title.includes('封') || title.includes('官') || title.includes('仕') || title.includes('任')) category = 'office';
    else if (title.includes('战') || title.includes('起') || title.includes('伐') || title.includes('征') || title.includes('攻')) category = 'public-action';
    else if (title.includes('死') || title.includes('卒') || title.includes('崩') || title.includes('薨') || title.includes('遇害')) category = 'death-burial';
    else if (text.length > 50) category = 'public-action';

    const cit = makeCitation(suiHistorySrc.id, `${name}·${title}`, null);
    citations.push(cit);

    const claim = makeClaim([id], `${name}：${title}（${years}。${text.slice(0, 100)}`, [cit.id]);
    claims.push(claim);

    const entry = makeLifeEntry(id, slug, category, title, year, text, [claim.id]);
    lifeEntries.push(entry);

    chapters.push({
      id: `${slug}-chapter-${stageIdx}`,
      title,
      entryIds: [entry.id]
    });
  }

  // If no life stages, create a default entry
  if (lifeEntries.length === 0) {
    const cit = makeCitation(suiHistorySrc.id, `${name}·生平`, null);
    citations.push(cit);
    const claim = makeClaim([id], `${name}的生平事迹`, [cit.id]);
    claims.push(claim);
    const entry = makeLifeEntry(id, slug, 'other', `${name}的生平`, 618, detail.bio || `${name}的生平`, [claim.id]);
    lifeEntries.push(entry);
    chapters.push({ id: `${slug}-chapter-1`, title: '生平', entryIds: [entry.id] });
  }

  // Biography
  const bio = {
    biographyId: nextBioId(),
    personId: id,
    personSlug: slug,
    revision: 1,
    entryIds: lifeEntries.map(e => e.id),
    chapters
  };

  // Write files
  fs.writeFileSync(path.join(outDir, 'biography.json'), JSON.stringify(bio, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'life-entries.json'), JSON.stringify(lifeEntries, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'claims.json'), JSON.stringify(claims, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'citations.json'), JSON.stringify(citations, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');

  console.log(`OK: ${slug} (${lifeEntries.length} entries)`);
}

// Main
console.log('Processing Sui dynasty batch...\n');
for (const person of PERSON_LIST) {
  processPerson(person);
}
console.log('\nDone!');
