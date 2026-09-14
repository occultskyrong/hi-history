import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const targetIndex = process.argv.indexOf('--dynasty');
const targetDynasty = targetIndex >= 0 ? process.argv[targetIndex + 1] : null;
if (!targetDynasty) throw new Error('用法：node scripts/sync-person-stories.mjs --dynasty <dynasty-id>');

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const projectStory = (event) => {
  const story = {
    id: event.id,
    year: event.year,
    date: event.date,
    temporal: event.temporal,
    afterEventIds: event.afterEventIds,
    title: event.title,
    summary: event.summary,
    people: event.people,
    places: event.places,
    topics: event.topics,
    sourceCount: event.sourceCount,
    major: event.major,
    kind: event.kind
  };
  if (event.kind === 'process') story.processCount = event.processCount;
  if (event.regimeIds) story.regimeIds = event.regimeIds;
  return story;
};

const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
if (!manifest.dynasties.some((dynasty) => dynasty.id === targetDynasty)) {
  throw new Error(`未知朝代分片：${targetDynasty}`);
}
const allEvents = [];
for (const dynasty of manifest.dynasties) {
  const events = await readJson(path.join(DATA_ROOT, dynasty.id, 'events.json'));
  allEvents.push(...events);
}
const eventById = new Map(allEvents.map((event) => [event.id, event]));
const peopleFile = path.join(DATA_ROOT, targetDynasty, 'people.json');
const people = await readJson(peopleFile);
let updated = 0;
for (const person of Object.values(people)) {
  const next = [];
  const seen = new Set();
  for (const story of person.story || []) {
    const id = typeof story === 'string' ? story : story.id;
    const event = eventById.get(id);
    if (!event || seen.has(id)) continue;
    const projection = projectStory(event);
    if (JSON.stringify(story) !== JSON.stringify(projection)) updated += 1;
    next.push(projection);
    seen.add(id);
  }
  person.story = next.sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
}
await writeJson(peopleFile, people);
console.log(JSON.stringify({ dynastyId: targetDynasty, updated }, null, 2));
