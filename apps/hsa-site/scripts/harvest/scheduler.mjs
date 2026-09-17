#!/usr/bin/env node
// 人物传记批量采集调度器（LongCat 抽取 + 可插拔检索）
// 用法：
//   node scripts/harvest/scheduler.mjs --dry-run         # 不调用 API，验证调度逻辑
//   node scripts/harvest/scheduler.mjs --limit 2         # 只处理前 N 人
//   node scripts/harvest/scheduler.mjs --people han-xin  # 指定人物 slug（逗号分隔）
//   node scripts/harvest/scheduler.mjs --reset           # 清空状态与产出
import { readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { retrieve } from './retriever.mjs';
import { extract } from './extractor.mjs';
import { validateRecord, detectDuplicates, overallConfidence } from './validate.mjs';
import { loadState, saveState, appendLog, appendRecord, writeJson, toCsv, ensureDir } from './state.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(HERE, '..', '..');
const CONFIG = path.join(HERE, 'harvest.config.json');

const args = process.argv.slice(2);
const flag = (name, def = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : def;
};
const has = (name) => args.includes(`--${name}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms) => ms * (0.5 + Math.random());

// ---- 令牌桶限流 ----
class RateLimiter {
  constructor(perMin) { this.capacity = perMin; this.tokens = perMin; this.last = Date.now(); }
  async take() {
    if (!this.capacity || this.capacity <= 0) return;
    for (;;) {
      const now = Date.now();
      this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 60000) * this.capacity);
      this.last = now;
      if (this.tokens >= 1) { this.tokens -= 1; return; }
      await sleep(Math.ceil(((1 - this.tokens) / this.capacity) * 60000) + 50);
    }
  }
}

// ---- 并发池：有空位即补位 ----
async function pool(tasks, limit, worker) {
  const queue = [...tasks];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (;;) {
      const item = queue.shift();
      if (!item) return;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

function shouldRetry(err) {
  if (err.name === 'AbortError' || err.code === 'ABORT_ERR') return true;
  const s = err.status;
  if (s === 429) return true;
  if (s >= 500 && s <= 599) return true;
  if (s >= 400 && s <= 499) return false; // 400/401/403 等不重试
  return true; // 网络错误、解析失败
}

async function main() {
  const cfg = JSON.parse(readFileSync(CONFIG, 'utf8'));
  const outDir = path.resolve(SITE_ROOT, cfg.output.dir);
  const stateFile = path.join(outDir, 'state.json');
  const logFile = path.join(outDir, 'harvest.log.jsonl');
  const jsonFile = path.join(outDir, 'people.json');
  const csvFile = path.join(outDir, 'people.csv');
  const recordsDir = path.join(outDir, 'records');

  if (has('reset')) {
    rmSync(outDir, { recursive: true, force: true });
    console.log('已清空输出目录', outDir);
  }
  ensureDir(outDir);

  let people = cfg.people;
  const only = flag('people');
  if (typeof only === 'string') {
    const set = new Set(only.split(',').map((s) => s.trim()));
    people = people.filter((p) => set.has(p.slug));
  }
  const limit = Number(flag('limit', 0));
  if (limit > 0) people = people.slice(0, limit);

  const state = loadState(stateFile);
  const done = new Set(state.completed);
  const pending = people.filter((p) => !done.has(p.slug));

  console.log(`清单 ${people.length} 人 | 已完成 ${done.size} | 待处理 ${pending.length} | 并发 ${cfg.schedule.concurrency} | 限流 ${cfg.schedule.rateLimitPerMin}/min${has('dry-run') ? ' | DRY-RUN' : ''}`);

  const limiter = new RateLimiter(cfg.schedule.rateLimitPerMin);
  const results = [];
  const t0 = Date.now();

  await pool(pending, cfg.schedule.concurrency, async (person) => {
    const started = Date.now();
    let attempt = 0;
    let lastErr = null;
    for (;;) {
      attempt += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.schedule.taskTimeoutMs);
      try {
        await limiter.take();
        const material = await retrieve(person, cfg.retriever, SITE_ROOT, HERE);
        if (!material.ok) throw Object.assign(new Error(material.reason || '无素材'), { status: 412 });

        const { record } = await extract(person, material, cfg.model, {
          signal: controller.signal,
          dryRun: has('dry-run'),
        });
        const validated = validateRecord(person, record, material);
        validated.overallConfidence = overallConfidence(validated);
        validated.scope = cfg.scope?.domain || null;
        validated.provenance = {
          model: cfg.model.id,
          retriever: cfg.retriever.mode,
          materialItems: material.items.length,
          materialChars: material.items.reduce((n, m) => n + m.quote.length, 0),
          attempts: attempt,
          durationMs: Date.now() - started,
          extractedAt: new Date().toISOString(),
          dryRun: has('dry-run'),
        };

        // 每人写独立分片：避免并发 worker 读-改-写同一文件导致的竞态（读到半截文件会 JSON.parse 失败）
        writeJson(path.join(recordsDir, `${person.slug}.json`), validated);
        results.push(validated);
        state.completed.push(person.slug);
        saveState(stateFile, state);
        appendLog(logFile, { personId: person.slug, phase: 'extract', status: 'ok', attempt, durationMs: Date.now() - started, issues: validated.issues.length });
        console.log(`  ✓ ${person.slug}（${validated.overallConfidence}，${attempt} 次，${Date.now() - started}ms，问题 ${validated.issues.length}）`);
        return;
      } catch (err) {
        lastErr = err;
        const retryable = shouldRetry(err) && attempt <= cfg.schedule.maxRetries;
        appendLog(logFile, {
          personId: person.slug, phase: 'extract', status: retryable ? 'retry' : 'failed',
          attempt, durationMs: Date.now() - started, error: String(err.message || err).slice(0, 300),
        });
        if (!retryable) break;
        const waitMs = err.status === 429 && err.retryAfter
          ? Number(err.retryAfter) * 1000
          : jitter(cfg.schedule.retryBaseMs * 2 ** (attempt - 1));
        console.log(`  ↻ ${person.slug} 第 ${attempt} 次失败（${String(err.message).slice(0, 60)}），${Math.round(waitMs)}ms 后重试`);
        await sleep(waitMs);
      } finally {
        clearTimeout(timer);
      }
    }
    state.failed.push({ slug: person.slug, reason: String(lastErr?.message || lastErr).slice(0, 300), at: new Date().toISOString() });
    saveState(stateFile, state);
    console.log(`  ✗ ${person.slug} 失败：${String(lastErr?.message || lastErr).slice(0, 120)}`);
  });

  // 汇总输出：以分片为准（分片是断点续跑的唯一事实来源，people.json 只是汇总视图）
  ensureDir(recordsDir);
  const all = readdirSync(recordsDir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return JSON.parse(readFileSync(path.join(recordsDir, f), 'utf8')); } catch { return null; }
  }).filter(Boolean);
  const dups = detectDuplicates(all);
  for (const d of dups) {
    const rec = all.find((r) => r.personId === d.personId);
    if (rec && d.duplicateOf) { rec.duplicateOf = d.duplicateOf; rec.issues = [...(rec.issues || []), `疑似与 ${d.duplicateOf} 重复，未自动合并`]; }
  }
  writeJson(jsonFile, all);
  if ((cfg.output.formats || []).includes('csv')) writeFileSync(csvFile, toCsv(all)); // CSV 是文本，不能走 writeJson（会被 JSON.stringify 包成整串）
  appendLog(logFile, { phase: 'summary', status: 'done', total: people.length, completed: state.completed.length, failed: state.failed.length, durationMs: Date.now() - t0 });

  console.log(`\n完成：成功 ${state.completed.length} / 失败 ${state.failed.length}，耗时 ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(`产出：${jsonFile}${cfg.output.formats.includes('csv') ? `\n      ${csvFile}` : ''}\n状态：${stateFile}\n日志：${logFile}`);
}

main().catch((e) => { console.error('调度器异常：', e); process.exit(1); });
