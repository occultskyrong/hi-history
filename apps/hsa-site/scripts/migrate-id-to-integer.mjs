#!/usr/bin/env node
// 彻底整型化 dynasties：所有主体的 id 字段值改为整型主键，原字符串 slug 移到 <type>Slug 字段。
// 规则：id=整型（唯一主键）；slug=原字符串（可读外部标识/路径，不参与关联）；删除与 id 同值的冗余 xxId 字段。
// 对象容器（details/processes/people）键改为 String(整型 id)——JS 对象键自动与整型互转，访问不变。
// 用法：node scripts/migrate-id-to-integer.mjs [--check]（--check 空跑不写）

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data', 'dynasties');
const CHECK = process.argv.includes('--check');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const write = (p, d) => { if (!CHECK) writeFileSync(p, JSON.stringify(d, null, 2) + '\n'); };
const report = { dynasties: 0, periods: 0, events: 0, details: 0, processes: 0, subevents: 0, people: 0, stories: 0 };

// ---- 第一遍：建立全局 slug -> 整型 映射 ----
const eventSlugToId = new Map();
const subEventSlugToId = new Map();
const personSlugToId = new Map();
for (const entry of readdirSync(DATA, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(DATA, entry.name);
  if (existsSync(path.join(dir, 'events.json'))) {
    for (const ev of read(path.join(dir, 'events.json'))) {
      if (ev.eventSlug) { eventSlugToId.set(ev.eventSlug, ev.id); continue; } // 幂等：已迁移
      eventSlugToId.set(ev.id, ev.eventId);
    }
  }
  if (existsSync(path.join(dir, 'processes.json'))) {
    for (const proc of Object.values(read(path.join(dir, 'processes.json')))) {
      for (const sub of proc.subevents || []) {
        if (sub.subEventSlug) { subEventSlugToId.set(sub.subEventSlug, sub.id); continue; }
        subEventSlugToId.set(sub.id, sub.subEventId);
      }
    }
  }
  if (existsSync(path.join(dir, 'people.json'))) {
    for (const rec of Object.values(read(path.join(dir, 'people.json')))) {
      const prof = rec.profile || {};
      if (prof.personSlug) { personSlugToId.set(prof.personSlug, prof.id); continue; }
      personSlugToId.set(prof.id, prof.personId);
    }
  }
}

// ---- manifest：dynasty/period 的 id 改整型 ----
const manifestPath = path.join(DATA, 'manifest.json');
const manifest = read(manifestPath);
const dynastySlugToId = new Map();
const periodSlugToId = new Map();
for (const d of manifest.dynasties) {
  if (d.slug) { dynastySlugToId.set(d.slug, d.id); continue; }
  dynastySlugToId.set(d.id, d.dynastyId);
  d.slug = d.id;
  d.id = d.dynastyId;
  delete d.dynastyId;
  report.dynasties += 1;
  for (const p of d.periods) {
    if (p.slug) { periodSlugToId.set(`${d.slug}/${p.slug}`, p.id); continue; }
    periodSlugToId.set(`${d.slug}/${p.id}`, p.periodId);
    p.slug = p.id;
    p.id = p.periodId;
    delete p.periodId;
    report.periods += 1;
  }
}
write(manifestPath, manifest);

// ---- 第二遍：各分片 ----
for (const entry of readdirSync(DATA, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const name = entry.name;
  const dir = path.join(DATA, name);

  if (name !== 'shared' && existsSync(path.join(dir, 'events.json'))) {
    const events = read(path.join(dir, 'events.json'));
    for (const ev of events) {
      if (ev.eventSlug) continue; // 幂等
      ev.eventSlug = ev.id;
      ev.id = ev.eventId;
      delete ev.eventId;
      report.events += 1;
    }
    write(path.join(dir, 'events.json'), events);

    // details：键 slug -> String(事件整型 id)；detail.id -> 整型
    if (existsSync(path.join(dir, 'details.json'))) {
      const details = read(path.join(dir, 'details.json'));
      const out = {};
      for (const [key, det] of Object.entries(details)) {
        const slug = det.eventSlug ?? key;
        const eventId = eventSlugToId.get(slug);
        if (eventId === undefined) throw new Error(`${name}/details: 键 ${key} 无对应事件`);
        det.eventSlug = slug;
        // 幂等：id 已是整型则不再从已删除的 detailId 重建
        if (!Number.isInteger(det.id)) { det.id = det.detailId; delete det.detailId; }
        out[String(eventId)] = det;
        report.details += 1;
      }
      write(path.join(dir, 'details.json'), out);
    }

    // processes：键 slug -> String(事件整型 id)；process.id、subEvent.id -> 整型
    if (existsSync(path.join(dir, 'processes.json'))) {
      const processes = read(path.join(dir, 'processes.json'));
      const out = {};
      for (const [key, proc] of Object.entries(processes)) {
        const slug = proc.subevents?.[0]?.subEventSlug ? (proc.eventSlug ?? key) : key;
        const eventId = eventSlugToId.get(proc.eventSlug ?? key);
        if (eventId === undefined) throw new Error(`${name}/processes: 键 ${key} 无对应事件`);
        proc.eventSlug = proc.eventSlug ?? key;
        if (!Number.isInteger(proc.id)) { proc.id = proc.processId; delete proc.processId; }
        for (const sub of proc.subevents || []) {
          // 幂等：subEventSlug 只登记一次；id 已是整型则跳过转换
          if (!sub.subEventSlug) sub.subEventSlug = sub.id;
          if (!Number.isInteger(sub.id)) sub.id = sub.subEventId;
          delete sub.subEventId;
          report.subevents += 1;
        }
        out[String(eventId)] = proc;
        report.processes += 1;
      }
      write(path.join(dir, 'processes.json'), out);
    }
  }

  // people（含 shared）：键 slug -> String(人物整型 id)；profile.id -> 整型；story[].id 改整型
  if (existsSync(path.join(dir, 'people.json'))) {
    const people = read(path.join(dir, 'people.json'));
    const out = {};
    for (const [key, rec] of Object.entries(people)) {
      const prof = rec.profile || {};
      // story 副本清理始终执行（幂等）：id 整型化 + 删除 eventSlug
      for (const story of rec.story || []) {
        if (!Number.isInteger(story.id)) story.id = eventSlugToId.get(story.eventSlug ?? story.id) ?? story.id;
        if (story.eventSlug !== undefined) { delete story.eventSlug; report.stories += 1; }
      }
      if (prof.personSlug) { out[key] = rec; continue; } // 幂等
      const personId = prof.personId;
      prof.personSlug = prof.id;
      prof.id = personId;
      delete prof.personId;
      out[String(personId)] = rec;
      report.people += 1;
    }
    write(path.join(dir, 'people.json'), out);
  }
}

console.log(`${CHECK ? 'check（未写盘）' : 'write'} 完成:`, JSON.stringify(report));
