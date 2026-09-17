const fs = require('fs');
const path = require('path');

// 1. Update index.json
const base = 'apps/hsa-site/data/biographies';
const idx = JSON.parse(fs.readFileSync(path.join(base, 'index.json'), 'utf8'));
const dirs = fs.readdirSync(base).filter(d => fs.statSync(path.join(base, d)).isDirectory()).sort();
let added = 0;
for (const dir of dirs) {
  const p = 'biographies/' + dir + '/biography.json';
  if (idx.items.some(x => x.path === p)) continue;
  const bio = JSON.parse(fs.readFileSync(path.join(base, dir, 'biography.json'), 'utf8'));
  idx.items.push({ personId: bio.personId, path: p, revision: 1 });
  added++;
}
fs.writeFileSync(path.join(base, 'index.json'), JSON.stringify(idx, null, 2) + '\n');
console.log('Index updated: +' + added + ' items, total:', idx.items.length);

// 2. Bump version
const files = [
  'apps/hsa-site/package.json',
  'apps/hsa-site/data/schema.json',
  'apps/hsa-site/data/dynasties/manifest.json',
  'apps/hsa-site/index.html',
  'apps/hsa-site/scripts/event-identity-review-epochs.json',
  'apps/hsa-site/scripts/content-issue-baseline.json'
];
for (const f of files) {
  let t = fs.readFileSync(f, 'utf8');
  // Replace specific version number
  t = t.replace(/0\.70\.17/g, '0.70.18');
  fs.writeFileSync(f, t);
  console.log('Bumped:', f);
}

console.log('\nAll done!');
