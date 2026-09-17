const fs = require('fs');
const path = require('path');

const base = 'apps/hsa-site/data/biographies';
const dirs = fs.readdirSync(base).filter(d => fs.statSync(path.join(base, d)).isDirectory()).sort();

let fixed = 0;
for (const d of dirs) {
  const p = path.join(base, d, 'life-entries.json');
  if (!fs.existsSync(p)) continue;
  const les = JSON.parse(fs.readFileSync(p, 'utf8'));
  let changed = false;

  for (const e of les) {
    // Fix temporal issues
    if (e.temporal) {
      if (e.temporal.certainty === 'confirmed' && e.temporalBasis) {
        delete e.temporalBasis;
        changed = true;
      }
      if (e.temporal.end && e.temporal.precision !== 'year') {
        e.temporal.precision = 'year';
        changed = true;
      }
      if (e.temporal.precision === 'year') {
        if (e.temporal.start && e.temporal.start.month !== null) {
          e.temporal.start.month = null;
          e.temporal.start.day = null;
          e.temporal.start.leapMonth = null;
          changed = true;
        }
        if (e.temporal.end && e.temporal.end.month !== null) {
          e.temporal.end.month = null;
          e.temporal.end.day = null;
          e.temporal.end.leapMonth = null;
          changed = true;
        }
      }
      if (e.temporal.start && e.temporal.start.month !== null && e.temporal.start.leapMonth === null) {
        e.temporal.start.leapMonth = false;
        changed = true;
      }
      if (e.temporal.end && e.temporal.end.month !== null && e.temporal.end.leapMonth === null) {
        e.temporal.end.leapMonth = false;
        changed = true;
      }
      if (e.temporal.certainty === 'probable' && !e.temporalBasis) {
        e.temporalBasis = '原文未系年，据史料叙次推定';
        changed = true;
      }
    }

    // Fix empty claimIds
    for (const pa of e.paragraphs || []) {
      if (!pa.claimIds || pa.claimIds.length === 0) {
        const claimsPath = path.join(base, d, 'claims.json');
        if (fs.existsSync(claimsPath)) {
          const claims = JSON.parse(fs.readFileSync(claimsPath, 'utf8'));
          if (claims.length > 0) {
            pa.claimIds = [claims[0].id];
            changed = true;
          }
        }
      }
    }

    // Fix source references in text
    for (const pa of e.paragraphs || []) {
      let text = pa.text;
      text = text.replace(/《[^》]+》[：:]/g, '');
      text = text.replace(/《[^》]+》记[^，。；]*/g, '');
      text = text.replace(/本传[：:]?/g, '');
      text = text.replace(/别传[：:]?/g, '');
      text = text.replace(/正文记[^，。；]*/g, '');
      text = text.replace(/注引[^，。；]*/g, '');
      text = text.replace(/按语指出[^，。；]*/g, '');
      text = text.replace(/据载[^，。；]*/g, '');
      text = text.replace(/史称[^，。；]*/g, '');
      text = text.replace(/转引记载[^，。；]*/g, '');
      text = text.replace(/纪文[：:]?/g, '');
      if (text !== pa.text) {
        pa.text = text;
        changed = true;
      }
    }
  }

  if (changed) {
    fs.writeFileSync(p, JSON.stringify(les, null, 2) + '\n');
    fixed++;
  }
}

console.log('Fixed', fixed, 'files');
