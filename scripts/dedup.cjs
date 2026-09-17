const fs = require('fs');
const path = require('path');

const base = 'apps/hsa-site/data/biographies';
const dirs = fs.readdirSync(base).filter(d => fs.statSync(path.join(base, d)).isDirectory()).sort();
const valid = dirs.filter(d => ['life-entries.json', 'claims.json', 'citations.json', 'sources.json'].every(f => fs.existsSync(path.join(base, d, f))));

const old = {};
for (const d of valid) {
  const p = path.join(base, d);
  try {
    old[d] = {
      les: JSON.parse(fs.readFileSync(p + '/life-entries.json', 'utf8')).map(x => x.id),
      cs: JSON.parse(fs.readFileSync(p + '/claims.json', 'utf8')).map(x => x.id),
      cits: JSON.parse(fs.readFileSync(p + '/citations.json', 'utf8')).map(x => x.id),
      ss: JSON.parse(fs.readFileSync(p + '/sources.json', 'utf8')).map(x => x.id)
    };
  } catch (e) {}
}

let s_le = 8100000, s_cs = 8200000, s_cit = 8300000, s_ss = 8400000;
const m = {};
for (const d of Object.keys(old).sort()) {
  m[d] = {};
  for (const id of old[d].les) m[d][id] = ++s_le;
  for (const id of old[d].cs) m[d][id] = ++s_cs;
  for (const id of old[d].cits) m[d][id] = ++s_cit;
  for (const id of old[d].ss) m[d][id] = ++s_ss;
}

for (const d of Object.keys(old).sort()) {
  const p = path.join(base, d);
  const mp = m[d];
  const rm = a => (a || []).map(id => mp[id] || id);
  let bio = null;
  try { bio = JSON.parse(fs.readFileSync(p + '/biography.json', 'utf8')); } catch (e) {}
  const les = JSON.parse(fs.readFileSync(p + '/life-entries.json', 'utf8'));
  const cs = JSON.parse(fs.readFileSync(p + '/claims.json', 'utf8'));
  const cits = JSON.parse(fs.readFileSync(p + '/citations.json', 'utf8'));
  const ss = JSON.parse(fs.readFileSync(p + '/sources.json', 'utf8'));
  if (bio) {
    bio.entryIds = rm(bio.entryIds);
    for (const ch of bio.chapters || []) ch.entryIds = rm(ch.entryIds);
    fs.writeFileSync(p + '/biography.json', JSON.stringify(bio, null, 2) + '\n');
  }
  for (const e of les) {
    e.id = mp[e.id] || e.id;
    e.afterEntryIds = rm(e.afterEntryIds);
    for (const pa of e.paragraphs || []) pa.claimIds = rm(pa.claimIds);
  }
  for (const c of cs) {
    c.id = mp[c.id] || c.id;
    c.alternativeClaimIds = rm(c.alternativeClaimIds);
    for (const ev of c.evidence || []) ev.citationId = mp[ev.citationId] || ev.citationId;
  }
  for (const c of cits) {
    c.id = mp[c.id] || c.id;
    c.sourceId = mp[c.sourceId] || c.sourceId;
    c.derivedFromCitationIds = rm(c.derivedFromCitationIds);
  }
  for (const s of ss) { s.id = mp[s.id] || s.id; }
  fs.writeFileSync(p + '/life-entries.json', JSON.stringify(les, null, 2) + '\n');
  fs.writeFileSync(p + '/claims.json', JSON.stringify(cs, null, 2) + '\n');
  fs.writeFileSync(p + '/citations.json', JSON.stringify(cits, null, 2) + '\n');
  fs.writeFileSync(p + '/sources.json', JSON.stringify(ss, null, 2) + '\n');
}

let next = 8007000;
for (const d of valid) {
  try {
    const p = path.join(base, d);
    const bio = JSON.parse(fs.readFileSync(p + '/biography.json', 'utf8'));
    if (bio.biographyId) {
      bio.biographyId = next++;
      fs.writeFileSync(p + '/biography.json', JSON.stringify(bio, null, 2) + '\n');
    }
  } catch (e) {}
}

console.log('DONE');
