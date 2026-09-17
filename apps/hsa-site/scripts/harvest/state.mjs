// 状态、日志与输出：断点续跑 + JSONL 任务日志 + JSON/CSV 产出
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import path from 'node:path';

export function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function loadState(file) {
  if (!existsSync(file)) return { completed: [], failed: [], startedAt: new Date().toISOString() };
  try {
    const s = JSON.parse(readFileSync(file, 'utf8'));
    return { completed: s.completed || [], failed: s.failed || [], startedAt: s.startedAt };
  } catch {
    return { completed: [], failed: [], startedAt: new Date().toISOString() };
  }
}

export function saveState(file, state) {
  ensureDir(path.dirname(file));
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

export function appendLog(file, entry) {
  ensureDir(path.dirname(file));
  appendFileSync(file, `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
}

// 原子写：先写临时文件再改名，避免中途退出写坏结果文件
export function writeJson(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

export function appendRecord(jsonFile, record) {
  ensureDir(path.dirname(jsonFile));
  let all = [];
  if (existsSync(jsonFile)) {
    try { all = JSON.parse(readFileSync(jsonFile, 'utf8')); } catch { all = []; }
  }
  const idx = all.findIndex((r) => r.personId === record.personId);
  if (idx >= 0) all[idx] = record; else all.push(record);
  writeJson(jsonFile, all);
  return all;
}

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = Array.isArray(v) ? v.join('；') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(records) {
  const head = ['personId', 'name', 'name_confidence', 'aliases', 'birth_year', 'birth_label', 'death_year', 'death_label',
    'dynasty', 'nationality', 'occupations', 'timeline_count', 'timeline_first', 'achievements', 'works',
    'relations', 'source_urls', 'overall_confidence', 'issues'];
  const lines = [head.join(',')];
  for (const r of records) {
    lines.push([
      r.personId,
      r.name.value,
      r.name.confidence,
      (r.aliases.value || []).join('；'),
      r.birth.value?.year ?? '',
      r.birth.value?.label ?? '',
      r.death.value?.year ?? '',
      r.death.value?.label ?? '',
      r.dynasty.value,
      r.nationality.value,
      (r.occupations.value || []).join('；'),
      r.timeline.length,
      r.timeline[0] ? `${r.timeline[0].yearLabel} ${r.timeline[0].event}` : '',
      (r.achievements.value || []).join('；'),
      (r.works.value || []).join('；'),
      r.relations.map((x) => `${x.name}(${x.relation})`).join('；'),
      r.sourceLinks.map((s) => s.url || s.title).join('；'),
      r.overallConfidence,
      (r.issues || []).join(' | '),
    ].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}
