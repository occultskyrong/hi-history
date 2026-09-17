#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(readFileSync(path.join(root, 'data', 'schema.json'), 'utf8'));
assert.equal(schema.tabs.length, 17, 'schema display must retain 17 tabs');
const classes = new Map(schema.tabs.flatMap((tab) => (tab.classes || []).map((item) => [item.name, item])));
assert.equal(classes.size, 37, 'schema display must retain 37 classes');
const field = (className, name) => {
  const item = classes.get(className);
  assert.ok(item, `missing class ${className}`);
  const result = item.fields?.find((entry) => entry.name === name);
  assert.ok(result, `missing ${className}.${name}`);
  return result;
};
assert.equal(field('EventProcess', 'id').type, 'integer');
assert.equal(field('PersonDetail', 'id').type, 'integer');
assert.equal(classes.get('PersonDetail').fields.some((entry) => entry.name === 'personId'), false, 'PersonDetail must not display redundant personId');
assert.equal(field('PersonStory', 'id').type, 'integer');
assert.equal(field('PersonStory', 'afterEventIds').type, 'integer[]');
assert.equal(field('PersonConnection', 'personId').type, 'integer');
assert.equal(field('Biography', 'biographyId').type, 'integer');
for (const className of ['LifeEntry', 'Claim', 'Citation', 'Source']) assert.equal(field(className, 'id').type, 'integer');
assert.equal(field('BiographyIndex', 'items').type, 'BiographyIndexItem[]');
assert.equal(field('BiographyIndexItem', 'personId').type, 'integer');
console.log('schema display regression: PASS');
