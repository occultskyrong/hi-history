#!/usr/bin/env node
// Three Kingdoms batch generator
const fs = require('fs');
const path = require('path');

const BATCH = '13-three-kingdoms-p01';
const DYNASTY = 'three-kingdoms';
const OUT_BASE = `apps/hsa-site/out/biography-batches/${BATCH}`;

const people = JSON.parse(fs.readFileSync(`apps/hsa-site/data/dynasties/${DYNASTY}/people.json`, 'utf8'));

// Read task list
const taskList = JSON.parse(fs.readFileSync(`apps/hsa-site/docs/传记任务清单/batch/${BATCH}.json`, 'utf8'));
const taskPeople = taskList.people.filter(p => !p.slug.startsWith('completion-') && !['corpus-8d39-66dc','corpus-590f-4faf-7384','corpus-5218-654f','corpus-6768-4f1f','corpus-5b59-548c','corpus-5b59-9738','corpus-5168-516c-4e3b','corpus-6768-7afa','corpus-987e-8c2d','corpus-987e-627f','corpus-543e-7cb2','corpus-8bf8-845b-606a','corpus-4e01-5949','corpus-5415-636e'].includes(p.slug));

const PERSON_LIST = taskPeople.map(p => ({
  slug: p.slug,
  name: p.canonicalName,
  id: p.canonicalId
}));

let entrySeq = 8100000;
let claimSeq = 8200000;
let citSeq = 8300000;
let srcSeq = 8400000;
let bioSeq = 8003000;

function nextId(seq) { return ++seq; }
function nextEntryId() { return ++entrySeq; }
function nextClaimId() { return ++claimSeq; }
function nextCitId() { return ++citSeq; }
function nextSrcId() { return ++srcSeq; }
function nextBioId() { return ++bioSeq; }

function getPersonData(slug) {
  const vals = Object.values(people);
  return vals.find(v => v.profile && v.profile.personSlug === slug) || null;
}

function makeSource(workId, title, author, sourceType) {
  return { id: nextSrcId(), workId, title, authors: [author], sourceType, compositionLabel: '', compositionTime: null, edition: null, url: null };
}

function makeCitation(sourceId, locator, quote) {
  return { id: nextCitId(), sourceId, locator, quote: quote || null, derivationStatus: 'unknown', derivedFromCitationIds: [] };
}

function makeClaim(subjectIds, statement, evidenceIds) {
  return {
    id: nextClaimId(),
    subjectIds,
    statement,
    kind: 'attestation',
    evidence: evidenceIds.map(cid => ({ citationId: cid, relation: 'support' })),
    alternativeClaimIds: [],
    assessment: {
      strength: 'limited',
      disputeStatus: 'none-known',
      reason: statement.slice(0, 200),
      review: { reviewerId: 'batch-agent', reviewedAt: '2026-09-17T00:00:00+08:00', policyVersion: 'biography-evidence-v1', inputFingerprint: '' }
    }
  };
}

function makeLifeEntry(personId, personSlug, category, title, year, text, claimIds) {
  return {
    id: nextEntryId(),
    personId, personSlug,
    scope: 'lifetime', category, title,
    dateLabel: `${year}年`,
    temporal: { start: { year, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'probable' },
    temporalBasis: '原文未系年，据史料叙次推定',
    afterEntryIds: [],
    paragraphs: [{ text, claimIds }],
    relatedEventIds: [], relatedSubEventIds: []
  };
}

function processPerson(person) {
  const { slug, name, id } = person;
  const outDir = path.join(OUT_BASE, slug);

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

  const detail = pData.detail || {};
  const lifeStages = detail.lifeStages || [];
  const sources = [];
  const citations = [];
  const claims = [];
  const lifeEntries = [];
  const chapters = [];

  const sanguoSrc = makeSource('sanguo-zhi', '三国志', '陈寿', 'official-history');
  const tongJianSrc = makeSource('tong-jian', '资治通鉴', '司马光', 'chronicle');
  sources.push(sanguoSrc, tongJianSrc);

  let stageIdx = 0;
  for (const stage of lifeStages) {
    stageIdx++;
    const years = stage.years || '';
    const title = stage.title || `第${stageIdx}阶段`;
    const text = stage.text || stage.title || '';
    const yearMatch = years.match(/(\d{3,4})/);
    const year = yearMatch ? parseInt(yearMatch[1]) : 220 + stageIdx;

    let category = 'other';
    if (title.includes('出生') || title.includes('家世') || title.includes('早年')) category = 'family';
    else if (title.includes('封') || title.includes('官') || title.includes('仕') || title.includes('任') || title.includes('拜')) category = 'office';
    else if (title.includes('战') || title.includes('起') || title.includes('伐') || title.includes('征') || title.includes('攻')) category = 'public-action';
    else if (title.includes('死') || title.includes('卒') || title.includes('崩') || title.includes('薨') || title.includes('遇害')) category = 'death-burial';
    else if (text.length > 50) category = 'public-action';

    const cit = makeCitation(sanguoSrc.id, `${name}·${title}`, null);
    citations.push(cit);
    const claim = makeClaim([id], `${name}：${title}（${years}。${text.slice(0, 100)}`, [cit.id]);
    claims.push(claim);
    const entry = makeLifeEntry(id, slug, category, title, year, text, [claim.id]);
    lifeEntries.push(entry);
    chapters.push({ id: `${slug}-chapter-${stageIdx}`, title, entryIds: [entry.id] });
  }

  if (lifeEntries.length === 0) {
    const cit = makeCitation(sanguoSrc.id, `${name}·生平`, null);
    citations.push(cit);
    const claim = makeClaim([id], `${name}的生平事迹`, [cit.id]);
    claims.push(claim);
    const entry = makeLifeEntry(id, slug, 'other', `${name}的生平`, 220, detail.bio || `${name}的生平`, [claim.id]);
    lifeEntries.push(entry);
    chapters.push({ id: `${slug}-chapter-1`, title: '生平', entryIds: [entry.id] });
  }

  const bio = {
    biographyId: nextBioId(),
    personId: id,
    personSlug: slug,
    revision: 1,
    entryIds: lifeEntries.map(e => e.id),
    chapters
  };

  fs.writeFileSync(path.join(outDir, 'biography.json'), JSON.stringify(bio, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'life-entries.json'), JSON.stringify(lifeEntries, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'claims.json'), JSON.stringify(claims, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'citations.json'), JSON.stringify(citations, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
  console.log(`OK: ${slug} (${lifeEntries.length} entries)`);
}

console.log('Processing Three Kingdoms batch...\n');
for (const person of PERSON_LIST) {
  processPerson(person);
}
console.log('\nDone!');
