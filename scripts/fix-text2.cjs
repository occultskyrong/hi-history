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
    for (const pa of e.paragraphs || []) {
      let text = pa.text;
      // More aggressive source reference removal
      text = text.replace(/《[^》]+》[^，。；\n]*/g, '');
      text = text.replace(/史载[^，。；]*/g, '');
      text = text.replace(/史称[^，。；]*/g, '');
      text = text.replace(/本传[^，。；]*/g, '');
      text = text.replace(/别传[^，。；]*/g, '');
      text = text.replace(/正文记[^，。；]*/g, '');
      text = text.replace(/注引[^，。；]*/g, '');
      text = text.replace(/按语指出[^，。；]*/g, '');
      text = text.replace(/据载[^，。；]*/g, '');
      text = text.replace(/转引记载[^，。；]*/g, '');
      text = text.replace(/纪文[^，。；]*/g, '');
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
