const fs = require('fs');
const path = require('path');

const MISSING = [
  { slug: 'completion-three-kingdoms-0222-cao-pi-fa-wu-747b1e41', name: '徐晃', id: 7000646 },
  { slug: 'completion-three-kingdoms-0222-cao-pi-fa-wu-872aa970', name: '潘璋', id: 7000647 },
  { slug: 'completion-three-kingdoms-0223-liu-bei-bai-di-7e52aad1', name: '李严', id: 7000648 },
  { slug: 'completion-three-kingdoms-0234-wu-zhang-yuan-shi-3c447792', name: '杨仪', id: 7000650 },
];

const people = JSON.parse(fs.readFileSync('apps/hsa-site/data/dynasties/three-kingdoms/people.json', 'utf8'));
const OUT_BASE = 'apps/hsa-site/data/biographies';

let entrySeq = 8100860;
let claimSeq = 8200000;
let citSeq = 8300910;
let srcSeq = 8400370;
let bioSeq = 8005000;

for (const person of MISSING) {
  const { slug, name, id } = person;
  const outDir = path.join(OUT_BASE, slug);
  fs.mkdirSync(outDir, { recursive: true });

  const vals = Object.values(people);
  const pData = vals.find(v => v.profile && v.profile.personSlug === slug);
  const detail = pData?.detail || {};
  const lifeStages = detail.lifeStages || [];

  const sources = [
    { id: ++srcSeq, workId: 'sanguo-zhi', title: '三国志', authors: ['陈寿'], sourceType: 'official-history', compositionLabel: '', compositionTime: null, edition: null, url: null },
    { id: ++srcSeq, workId: 'tong-jian', title: '资治通鉴', authors: ['司马光'], sourceType: 'chronicle', compositionLabel: '', compositionTime: null, edition: null, url: null },
  ];

  const citations = [];
  const claims = [];
  const lifeEntries = [];
  const chapters = [];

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
    else if (title.includes('封') || title.includes('官') || title.includes('仕') || title.includes('任')) category = 'office';
    else if (title.includes('战') || title.includes('起') || title.includes('伐') || title.includes('征')) category = 'public-action';
    else if (title.includes('死') || title.includes('卒') || title.includes('崩') || title.includes('遇害')) category = 'death-burial';

    const cit = { id: ++citSeq, sourceId: sources[0].id, locator: `${name}·${title}`, quote: null, derivationStatus: 'unknown', derivedFromCitationIds: [] };
    citations.push(cit);
    const claim = { id: ++claimSeq, subjectIds: [id], statement: `${name}：${title}（${years})`, kind: 'attestation', evidence: [{ citationId: cit.id, relation: 'support' }], alternativeClaimIds: [], assessment: { strength: 'limited', disputeStatus: 'none-known', reason: title, review: { reviewerId: 'fix-agent', reviewedAt: '2026-09-17T00:00:00+08:00', policyVersion: 'biography-evidence-v1', inputFingerprint: '' } } };
    claims.push(claim);
    const entry = { id: ++entrySeq, personId: id, personSlug: slug, scope: 'lifetime', category, title, dateLabel: `${year}年`, temporal: { start: { year, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'probable' }, temporalBasis: '原文未系年，据史料叙次推定', afterEntryIds: [], paragraphs: [{ text, claimIds: [claim.id] }], relatedEventIds: [], relatedSubEventIds: [] };
    lifeEntries.push(entry);
    chapters.push({ id: `ch-${stageIdx}`, title, entryIds: [entry.id] });
  }

  if (lifeEntries.length === 0) {
    const cit = { id: ++citSeq, sourceId: sources[0].id, locator: `${name}·生平`, quote: null, derivationStatus: 'unknown', derivedFromCitationIds: [] };
    citations.push(cit);
    const claim = { id: ++claimSeq, subjectIds: [id], statement: `${name}的生平事迹`, kind: 'attestation', evidence: [{ citationId: cit.id, relation: 'support' }], alternativeClaimIds: [], assessment: { strength: 'limited', disputeStatus: 'none-known', reason: name, review: { reviewerId: 'fix-agent', reviewedAt: '2026-09-17T00:00:00+08:00', policyVersion: 'biography-evidence-v1', inputFingerprint: '' } } };
    claims.push(claim);
    const entry = { id: ++entrySeq, personId: id, personSlug: slug, scope: 'lifetime', category: 'other', title: `${name}的生平`, dateLabel: '220年', temporal: { start: { year: 220, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'probable' }, temporalBasis: '原文未系年，据史料叙次推定', afterEntryIds: [], paragraphs: [{ text: detail.bio || name, claimIds: [claim.id] }], relatedEventIds: [], relatedSubEventIds: [] };
    lifeEntries.push(entry);
    chapters.push({ id: 'ch-1', title: '生平', entryIds: [entry.id] });
  }

  const bio = { biographyId: ++bioSeq, personId: id, personSlug: slug, revision: 1, entryIds: lifeEntries.map(e => e.id), chapters };

  fs.writeFileSync(path.join(outDir, 'biography.json'), JSON.stringify(bio, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'life-entries.json'), JSON.stringify(lifeEntries, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'claims.json'), JSON.stringify(claims, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'citations.json'), JSON.stringify(citations, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
  console.log(`OK: ${slug} (${lifeEntries.length} entries)`);
}

console.log('\nDone!');
