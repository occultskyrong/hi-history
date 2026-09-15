import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(path.join(SITE_ROOT, 'index.html'), 'utf8');
const packageVersion = JSON.parse(await readFile(path.join(SITE_ROOT, 'package.json'), 'utf8')).version;

assert.ok(
  source.includes(`<span class="version" id="version">${packageVersion}</span>`),
  '页面初始版本标记必须与 package.version 一致'
);

assert.match(
  source,
  /async function fetchJson\(path,cache='force-cache'\)/,
  '分片加载应继续使用可缓存策略'
);
assert.match(
  source,
  /const response=await fetch\(path,\{cache\}\)/,
  'fetchJson 应把调用方指定的缓存策略传给 fetch'
);
assert.match(
  source,
  /const dataPath=\(slug,file\)=>`\$\{DATA_ROOT\}\/\$\{encodeURIComponent\(slug\)\}\/\$\{file\}\?v=\$\{encodeURIComponent\(state\.manifest\.version\)\}`;/,
  '朝代分片 URL 应带 manifest.version 查询参数'
);
assert.match(
  source,
  /state\.sharedPeople=await fetchJson\(dataPath\('shared','people\.json'\)\);/,
  '共享人物分片 URL 也应带 manifest.version 查询参数'
);
assert.match(
  source,
  /state\.manifest=await fetchJson\('data\/dynasties\/manifest\.json','no-store'\);/,
  'manifest 应绕过浏览器缓存'
);
assert.match(
  source,
  /if\(!state\.schema\)state\.schema=await fetchJson\(`data\/schema\.json\?v=\$\{encodeURIComponent\(state\.manifest\.version\)\}`\);/,
  '数据结构定义应仅在进入对应 Tab 后按版本加载一次'
);

console.log('data loading policy: PASS');
