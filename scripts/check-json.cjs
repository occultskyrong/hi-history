const fs = require('fs');
const path = require('path');

const base = 'apps/hsa-site/data/biographies';
const dirs = fs.readdirSync(base).filter(d => fs.statSync(path.join(base, d)).isDirectory()).sort();

let bad = 0;
for (const d of dirs) {
  for (const f of ['biography.json', 'claims.json', 'citations.json', 'life-entries.json', 'sources.json']) {
    const p = path.join(base, d, f);
    if (!fs.existsSync(p)) continue;
    try {
      JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      console.log('BAD:', d, f, e.message);
      bad++;
    }
  }
}
console.log('Total bad:', bad);
