import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const here=new URL('./',import.meta.url),get=n=>readFile(new URL(n,here),'utf8').then(JSON.parse);
const [bio,entries,claims,app,server]=await Promise.all(['biography.json','life-entries.json','claims.json'].map(get).concat(['app.js','serve.mjs'].map(n=>readFile(new URL(n,here),'utf8'))));
assert.equal(bio.entryIds.length,23);assert.equal(entries.length,23);assert.equal(claims.length,50);assert.ok(entries.some(x=>x.id==='gy-life-death'));assert.ok(claims.some(x=>x.id==='gy-claim-machao-present'));
assert.ok(app.includes('const e=r[0]'),'排序必须逐个拓扑出队');assert.ok(app.includes('data-narrative'),'展开只能替换正文容器');assert.ok(app.includes("addEventListener('pagehide',save)"),'必须保存阅读位置');assert.ok(server.includes("(events|details|processes|people)\\.json"),'服务必须公开正式只读数据分片');console.log('preview data contract: PASS');
