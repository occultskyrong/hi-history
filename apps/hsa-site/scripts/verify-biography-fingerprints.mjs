#!/usr/bin/env node
// 校验传记断言的复核指纹与复核记录，依据《人物传记收集与整理逻辑》§8 与《人物传记数据结构》§6.1。
// 用法：node scripts/verify-biography-fingerprints.mjs [--write]
//   默认：只校验并报告；指纹不匹配记为 stale（待复核），属合法状态，不判失败
//   --write：重算并写回 inputFingerprint 与 reviewedAt；仅应在人工逐条复核完成后执行
//
// payload = { policyVersion, claim(排除 assessment), alternatives(直接异说, 排除 assessment),
//             citations(本主张所引 + 沿 derivedFromCitationIds 可达上游, 按 ID 去重),
//             sources(上述引文指向的 Source, 按 ID 去重) }
// 字节规范化按 RFC 8785 (JCS)：键按 UTF-16 代码单元排序、无空白、最小转义。

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIOS = path.join(ROOT, 'data', 'biographies');
const WRITE = process.argv.includes('--write');
// 当前已选规则版本，见《人物传记收集与整理逻辑》§1
const CURRENT_POLICY = 'biography-evidence-v1';

const errors = [];
const fail = (message) => errors.push(message);

function jcs(value) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('JCS 不接受非有限数字');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${jcs(value[key])}`).join(',')}}`;
}

const sha256Hex = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const byId = (items) => [...items].sort((left, right) => String(left.id).localeCompare(String(right.id), 'en'));
const strip = (claim) => {
  const { assessment, ...rest } = claim;
  return rest;
};

function buildPayload(claim, claimById, citationById, sourceById, policyVersion) {
  const alternatives = (claim.alternativeClaimIds || []).map((id) => claimById.get(id)).filter(Boolean).map(strip);
  const citations = new Map();
  const collect = (id, depth) => {
    if (depth > 8 || citations.has(id)) return;
    const citation = citationById.get(id);
    if (!citation) return;
    citations.set(id, citation);
    for (const upstream of citation.derivedFromCitationIds || []) collect(upstream, depth + 1);
  };
  for (const evidence of claim.evidence || []) collect(evidence.citationId, 0);
  const citationList = byId([...citations.values()]);
  const sources = new Map();
  for (const citation of citationList) {
    const source = sourceById.get(citation.sourceId);
    if (source) sources.set(source.id, source);
  }
  return {
    policyVersion,
    claim: strip(claim),
    alternatives: byId(alternatives),
    citations: citationList,
    sources: byId([...sources.values()]),
  };
}

if (!existsSync(BIOS)) {
  console.log('fingerprints: 无传记目录，跳过');
  process.exit(0);
}

const report = [];
for (const entry of readdirSync(BIOS, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(BIOS, entry.name);
  const read = (name) => (existsSync(path.join(dir, name)) ? JSON.parse(readFileSync(path.join(dir, name), 'utf8')) : null);
  const claims = read('claims.json');
  if (!claims) continue;
  const citations = read('citations.json') || [];
  const sources = read('sources.json') || [];
  const claimById = new Map(claims.map((c) => [c.id, c]));
  const citationById = new Map(citations.map((c) => [c.id, c]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  let valid = 0;
  let stale = 0;
  const staleIds = [];
  for (const claim of claims) {
    const label = `${entry.name}/${claim.id}`;
    const assessment = claim.assessment;
    if (!assessment) { fail(`${label}: 缺少 assessment`); continue; }
    const strength = assessment.strength;
    const dispute = assessment.disputeStatus;
    if (!['sufficient', 'limited', 'insufficient', 'unassessed'].includes(strength)) fail(`${label}: strength 非法 ${strength}`);
    if (!['none-known', 'contested', 'refuted', 'unchecked'].includes(dispute)) fail(`${label}: disputeStatus 非法 ${dispute}`);
    if (strength !== 'unassessed' && dispute === 'unchecked') fail(`${label}: 完成评定不得使用 unchecked`);
    if (dispute === 'refuted' && !(claim.evidence || []).some((e) => e.relation === 'contradict')) fail(`${label}: refuted 缺少 contradict 引用`);
    if (dispute === 'none-known' && ((claim.alternativeClaimIds || []).length || (claim.evidence || []).some((e) => e.relation === 'contradict'))) fail(`${label}: none-known 不得同时具有异说或 contradict`);
    if (dispute === 'contested' && !(claim.alternativeClaimIds || []).length && !(claim.evidence || []).some((e) => e.relation === 'contradict')) fail(`${label}: contested 未由异说或 contradict 表达`);

    const review = assessment.review;
    const completed = strength !== 'unassessed';
    if (completed && !review) { fail(`${label}: 完成评定缺少 review`); continue; }
    if (!review) continue;
    for (const field of ['reviewerId', 'reviewedAt', 'policyVersion']) {
      if (!review[field]) fail(`${label}: review 缺字段 ${field}`);
    }
    // inputFingerprint 允许为空（整理阶段尚未计算，即待复核）；非空时必须为 64 位小写十六进制
    if (review.inputFingerprint !== '' && !/^[0-9a-f]{64}$/.test(review.inputFingerprint || '')) fail(`${label}: inputFingerprint 不是 64 位小写十六进制`);
    if (review.policyVersion !== CURRENT_POLICY) fail(`${label}: policyVersion ${review.policyVersion} 不等于当前规则 ${CURRENT_POLICY}`);

    for (const evidence of claim.evidence || []) {
      if (!citationById.has(evidence.citationId)) fail(`${label}: evidence.citationId 不可解析 ${evidence.citationId}`);
    }
    const digest = sha256Hex(jcs(buildPayload(claim, claimById, citationById, sourceById, review.policyVersion)));
    if (digest === review.inputFingerprint) valid += 1;
    else {
      stale += 1;
      staleIds.push(claim.id);
      if (WRITE) {
        review.inputFingerprint = digest;
        review.reviewedAt = new Date().toISOString().replace(/\.\d{3}Z$/, '+08:00');
      }
    }
  }
  if (WRITE && stale) writeFileSync(path.join(dir, 'claims.json'), `${JSON.stringify(claims, null, 2)}\n`);
  report.push({ person: entry.name, claims: claims.length, valid, stale, staleSample: staleIds.slice(0, 3) });
}

console.log(`fingerprints: ${report.map((r) => `${r.person} valid=${r.valid} stale=${r.stale}`).join(' | ')}`);
if (report.some((r) => r.stale > 0)) {
  console.log(`WARN 指纹不匹配 ${report.reduce((n, r) => n + r.stale, 0)} 条，页面显示为待复核；人工复核后可运行 --write 重算`);
}
if (errors.length) {
  for (const error of errors.slice(0, 30)) console.error(`ERROR ${error}`);
  process.exitCode = 1;
} else {
  console.log('fingerprints: PASS（结构合规；stale 仅表示待复核）');
}
