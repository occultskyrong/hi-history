import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(SCRIPT_ROOT, '..');
const output = execFileSync(
  process.execPath,
  [path.join(SCRIPT_ROOT, 'audit-content.mjs'), '--all'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
);
const report = JSON.parse(output);

const baselineOutput = execFileSync(
  process.execPath,
  [path.join(SCRIPT_ROOT, 'audit-content.mjs'), '--all', '--baseline', path.join(SCRIPT_ROOT, 'content-issue-baseline.json')],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
);
const baselineReport = JSON.parse(baselineOutput);
assert.equal(baselineReport.baseline.regressionCount, 0, '当前内容问题不得新增或恶化');
assert.equal(baselineReport.baseline.mismatchCount, 0, '当前内容问题必须与批准基线精确匹配');
assert.equal(baselineReport.baseline.mode, 'current-issues-must-match-baseline');

for (const [key, count] of Object.entries(report.counts)) {
  if (key === 'events') continue;
  assert.ok(Array.isArray(report.issues?.[key]), `${key} 应输出完整问题列表`);
  assert.equal(report.issues[key].length, count, `${key} 的问题列表必须与计数一致`);
  assert.ok(
    report.issues[key].every((issue) => issue.dynastyId && issue.id && issue.title),
    `${key} 的每条问题必须可定位到朝代、ID 和标题`
  );
  assert.ok(
    report.issues[key].every((issue) => typeof issue.fingerprint === 'string' && issue.fingerprint.length === 16),
    `${key} 的每条问题必须携带稳定内容指纹`
  );
}

for (const key of ['invalidEvidenceUrl', 'summaryLong', 'chronologyUnder2', 'bannedSummary', 'bannedDetail', 'subeventOver700']) {
  assert.equal(report.counts[key], 0, `已清零的全库内容门禁 ${key} 不得复发`);
}

console.log('content audit report: PASS');
