import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const WRITE = process.argv.includes('--write');
const normalize = (text) => String(text ?? '').normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '');
const lengthOf = (text) => [...normalize(text)].length;
const sentenceParts = (text) => String(text ?? '').match(/[^；。！？]+[；。！？]?/g)?.map((part) => part.trim()).filter(Boolean) || [];
function extractiveSummary(summary) {
  const parts = sentenceParts(summary);
  if (parts.length < 2) return summary;
  const selected = [];
  for (const part of parts) {
    if (lengthOf(`${selected.join('')}${part}`) > 180) break;
    selected.push(part);
  }
  const candidate = selected.join('');
  return lengthOf(candidate) >= 50 && lengthOf(candidate) <= 180 ? candidate : summary;
}

const manifest = JSON.parse(await readFile(path.join(DATA_ROOT, 'manifest.json'), 'utf8'));
const report = { summariesChanged: 0, summarySamples: [] };

for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const eventsFile = path.join(root, 'events.json');
  const events = JSON.parse(await readFile(eventsFile, 'utf8'));

  for (const event of events) {
    if (lengthOf(event.summary) > 180) {
      const next = extractiveSummary(event.summary);
      if (next !== event.summary) {
        if (report.summarySamples.length < 5) report.summarySamples.push({ id: event.id, before: event.summary, after: next });
        event.summary = next;
        report.summariesChanged += 1;
      }
    }
  }

  if (WRITE) {
    await writeFile(eventsFile, `${JSON.stringify(events, null, 2)}\n`);
  }
}

console.log(JSON.stringify({ mode: WRITE ? 'write' : 'dry-run', ...report }, null, 2));
