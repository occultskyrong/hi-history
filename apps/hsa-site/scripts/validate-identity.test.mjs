#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VALIDATOR = path.join(SITE_ROOT, 'scripts', 'validate-identity.mjs');

const json = (root, relative, value) => {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`);
};

const fixture = () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'hsa-identity-fixture-'));
  json(root, 'data/dynasties/manifest.json', {
    dynasties: [{ id: 1000001, slug: 'test', periods: [{ id: 2000001, slug: 'test-period' }] }],
  });
  json(root, 'data/dynasties/test/events.json', [{
    id: 3000001, dynastyId: 1000001, periodId: 2000001, year: 1, afterEventIds: [], peopleIds: [], people: [],
  }]);
  json(root, 'data/dynasties/test/details.json', { 3000001: { id: 5000001, eventId: 3000001 } });
  json(root, 'data/dynasties/test/processes.json', {});
  json(root, 'data/dynasties/test/people.json', {
    7000001: { profile: { id: 7000001, name: '测试人物' }, detail: { id: 7000001 } },
  });
  json(root, 'data/biographies/index.json', {
    items: [{ personId: 7000001, path: 'biographies/test-person/biography.json', revision: 1 }],
  });
  json(root, 'data/biographies/test-person/biography.json', {
    biographyId: 8000001, personId: 7000001, personSlug: 'test-person', revision: 1,
    entryIds: [8100001], chapters: [{ id: 'life', title: '生平', entryIds: [8100001] }],
  });
  json(root, 'data/biographies/test-person/life-entries.json', [{
    id: 8100001, personId: 7000001, personSlug: 'test-person', scope: 'lifetime', category: 'other', title: '事迹',
    dateLabel: '公元1年', temporal: { start: { year: 1, month: null, day: null, leapMonth: null }, end: null, calendar: 'gregorian', precision: 'year', certainty: 'confirmed' }, afterEntryIds: [], paragraphs: [{ text: '发生一事。', claimIds: [8200001] }],
  }]);
  json(root, 'data/biographies/test-person/claims.json', [{
    id: 8200001, subjectIds: [7000001], statement: '测试陈述。', kind: 'attestation', evidence: [{ citationId: 8300001, relation: 'support' }], alternativeClaimIds: [],
  }]);
  json(root, 'data/biographies/test-person/citations.json', [{
    id: 8300001, sourceId: 8400001, locator: '卷一', quote: null, url: null, derivationStatus: 'unknown', derivedFromCitationIds: [],
  }]);
  json(root, 'data/biographies/test-person/sources.json', [{ id: 8400001, workId: 'work-test', title: '测试史料', authors: [], sourceType: 'other', compositionLabel: '不详', compositionTime: null, edition: null, url: null }]);
  return root;
};

const run = (root) => {
  try {
    return { status: 0, output: execFileSync(process.execPath, [VALIDATOR], { env: { ...process.env, HSA_SITE_ROOT: root }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (error) {
    return { status: error.status, output: `${error.stdout || ''}${error.stderr || ''}` };
  }
};

const scenarios = [
  ['valid fixture', () => {}, 0, 'identity: PASS'],
  ['missing event dynastyId', (root) => {
    json(root, 'data/dynasties/test/events.json', [{ id: 3000001, periodId: 2000001, year: 1, afterEventIds: [], peopleIds: [], people: [] }]);
  }, 1, 'dynastyId 必须是整型'],
  ['legacy person detail id', (root) => {
    json(root, 'data/dynasties/test/people.json', { 7000001: { profile: { id: 7000001, name: '测试人物' }, detail: { id: 'test-person', personId: 7000001 } } });
  }, 1, 'detail.id 必须等于 profile.id'],
  ['registered biography missing sources', (root) => {
    rmSync(path.join(root, 'data/biographies/test-person/sources.json'));
  }, 1, '已登记传记缺少必需文件'],
  ['chapter misses a registered entry', (root) => {
    json(root, 'data/biographies/test-person/biography.json', {
      biographyId: 8000001, personId: 7000001, personSlug: 'test-person', revision: 1,
      entryIds: [8100001], chapters: [{ id: 'life', title: '生平', entryIds: [] }],
    });
  }, 1, '未被章节覆盖'],
  ['life entry references legacy event slug', (root) => {
    json(root, 'data/biographies/test-person/life-entries.json', [{
      id: 8100001, personId: 7000001, personSlug: 'test-person', scope: 'lifetime', category: 'other', title: '事迹',
      dateLabel: '公元1年', temporal: { start: { year: 1, month: null, day: null, leapMonth: null }, end: null, calendar: 'gregorian', precision: 'year', certainty: 'confirmed' }, afterEntryIds: [], paragraphs: [{ text: '发生一事。', claimIds: [8200001] }], relatedEventIds: ['old-event'],
    }]);
  }, 1, 'relatedEventIds 指向不存在事件'],
  ['citation references legacy upstream slug', (root) => {
    json(root, 'data/biographies/test-person/citations.json', [{
      id: 8300001, sourceId: 8400001, locator: '卷一', quote: null, url: null, derivationStatus: 'derived', derivedFromCitationIds: ['old-citation'],
    }]);
  }, 1, 'derivedFromCitationIds 指向不存在引文'],
  ['biography date rejects year zero', (root) => {
    json(root, 'data/biographies/test-person/life-entries.json', [{
      id: 8100001, personId: 7000001, personSlug: 'test-person', scope: 'lifetime', category: 'other', title: '事迹', dateLabel: '不详',
      temporal: { start: { year: 0, month: 99, day: null, leapMonth: false }, end: null, calendar: 'gregorian', precision: 'month', certainty: 'confirmed' }, afterEntryIds: [], paragraphs: [{ text: '发生一事。', claimIds: [8200001] }],
    }]);
  }, 1, 'start.year 必须是非零整数'],
];

for (const [name, mutate, expectedStatus, expectedText] of scenarios) {
  const root = fixture();
  try {
    mutate(root);
    const result = run(root);
    assert.equal(result.status, expectedStatus, `${name}: ${result.output}`);
    assert.match(result.output, new RegExp(expectedText), `${name}: ${result.output}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

console.log('identity validation regression: PASS');
