// 检索器：可插拔地把素材交给抽取器。LongCat 无联网检索能力，素材必须由检索器提供。
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

// 从站内已有传记数据生成素材包（引用真实史源，避免凭空编写 URL）
export function fromBiography(siteRoot, slug) {
  const base = path.join(siteRoot, 'data', 'biographies', slug);
  if (!existsSync(path.join(base, 'claims.json'))) return [];
  const claims = JSON.parse(readFileSync(path.join(base, 'claims.json'), 'utf8'));
  const citations = JSON.parse(readFileSync(path.join(base, 'citations.json'), 'utf8'));
  const sources = JSON.parse(readFileSync(path.join(base, 'sources.json'), 'utf8'));
  const citById = new Map(citations.map((c) => [c.id, c]));
  const srcById = new Map(sources.map((s) => [s.id, s]));
  const items = [];
  for (const claim of claims) {
    for (const ev of claim.evidence || []) {
      const cit = citById.get(ev.citationId);
      if (!cit) continue;
      const src = srcById.get(cit.sourceId);
      const quote = cit.quote || claim.statement;
      if (!quote) continue;
      items.push({
        id: `m${items.length + 1}`,
        url: cit.url || null,
        title: src ? `${src.title}：${cit.locator || ''}`.replace(/：\s*$/, '') : (cit.locator || '未标注出处'),
        quote: String(quote).slice(0, 200),
      });
    }
  }
  return items;
}

// 离线语料：corpus/<slug>.json = { items: [{ id?, url, title, quote }] }
function fromCorpus(corpusDir, slug) {
  const file = path.join(corpusDir, `${slug}.json`);
  if (!existsSync(file)) return [];
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return (data.items || []).map((item, i) => ({
    id: item.id || `m${i + 1}`,
    url: item.url ?? null,
    title: item.title || '未标注出处',
    quote: String(item.quote || '').slice(0, 200),
  }));
}

export async function retrieve(person, cfg, siteRoot, harvestDir) {
  const { mode, corpusDir, minItems = 0, maxItems = 8 } = cfg;
  // 语料目录：优先相对站点根，其次相对本脚本目录（便于把语料与代码放在一起）
  const dirs = [path.resolve(siteRoot, corpusDir), path.resolve(harvestDir, corpusDir)];
  let items = [];
  if (mode === 'corpus') {
    for (const dir of dirs) {
      items = fromCorpus(dir, person.slug);
      if (items.length) break;
    }
  } else if (mode === 'biography') items = fromBiography(siteRoot, person.slug);
  else if (mode === 'manual') items = (person.materials || []).map((m, i) => ({ id: `m${i + 1}`, ...m }));
  else throw new Error(`未知检索模式：${mode}`);

  items = items.filter((it) => it.quote).slice(0, maxItems);
  return {
    slug: person.slug,
    items,
    ok: items.length >= Math.max(1, minItems),
    reason: items.length ? '' : '未检索到任何素材，无法抽取（该人物应标为 unknown 而不是让模型编造）',
  };
}
