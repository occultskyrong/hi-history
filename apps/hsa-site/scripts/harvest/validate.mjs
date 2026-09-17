// 校验器：反编造硬闸门 + 置信度与去重规则
const EMPTY = { value: null, confidence: 'unknown', sources: [], note: '' };

const isEmptyValue = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

function normQuote(s) {
  return String(s || '').replace(/\s+/g, '');
}

// 字段闸门：有值但无来源 -> 降级 unknown；引文不在素材中 -> 降级并记录
function gateField(field, materialIndex, issues, label) {
  if (!field || typeof field !== 'object') return { ...EMPTY, note: '模型未返回该字段' };
  const value = field.value ?? null;
  const ids = Array.isArray(field.materialIds) ? field.materialIds : [];
  const quotes = Array.isArray(field.quotes) ? field.quotes : [];
  const sources = ids
    .map((id) => materialIndex.get(String(id)))
    .filter(Boolean)
    .map((m) => ({ materialId: m.id, url: m.url, title: m.title, quote: m.quote }));

  if (isEmptyValue(value)) return { value: null, confidence: 'unknown', sources: [], note: field.note || '素材未载' };

  if (sources.length === 0) {
    issues.push(`${label}: 有值但无来源支撑，已降级为 unknown（疑似编造）`);
    return { value: null, confidence: 'unknown', sources: [], note: '原值无来源支撑，已按反编造规则降级' };
  }

  // 引文必须能在该字段所引的任一素材中实际找到（遍历全部引用，而非只看第一条）
  const corpus = ids.map((id) => normQuote(materialIndex.get(String(id))?.quote || '')).filter(Boolean).join('|');
  const bad = quotes.filter((q) => q && !corpus.includes(normQuote(q)));
  if (bad.length) {
    issues.push(`${label}: 引文与所引素材不一致（疑似改写或杜撰），置信度降为 low`);
    return { value, confidence: 'low', sources, note: (field.note ? `${field.note}；` : '') + '引文未与素材逐字匹配' };
  }

  let confidence = ['high', 'medium', 'low', 'unknown'].includes(field.confidence) ? field.confidence : 'medium';
  // 独立来源数 >=2 提升至 high；冲突时最低 low
  if (sources.length >= 2 && confidence === 'medium') confidence = 'high';
  return { value, confidence, sources, note: field.note || '' };
}

// 年份依据闸门：所引素材里没有年份线索却给出具体年份 -> 判为素材外知识，year 置空并降级
const YEAR_HINT = /(前?\s?\d{1,4}\s*年|元年|二年|三年|四年|五年|六年|七年|八年|九年|十\d?年|正元|建安|贞观|开元|洪武|康熙|光绪|宣统)/;
function gateYearEvidence(field, label, issues) {
  if (!field || typeof field.value !== 'object' || field.value === null) return field;
  if (!Number.isInteger(field.value.year)) return field;
  const quotes = (field.quotes || []).join(' ');
  if (YEAR_HINT.test(quotes)) return field;
  issues.push(`${label}: 所引素材无年份线索却给出 ${field.value.year} 年，疑为素材外知识，已置空`);
  return {
    value: { year: null, precision: 'unknown', label: field.value.label || null },
    confidence: 'low',
    sources: field.sources || [],
    note: `原抽取年份 ${field.value.year} 在所引素材中无依据，已按反编造规则置空，待人工复核`,
  };
}

function gateTimeline(items, materialIndex, issues) {
  const out = (Array.isArray(items) ? items : []).map((it, i) => {
    const ids = Array.isArray(it.materialIds) ? it.materialIds : [];
    const sources = ids.map((id) => materialIndex.get(String(id))).filter(Boolean)
      .map((m) => ({ materialId: m.id, url: m.url, title: m.title, quote: m.quote }));
    const event = it.event || '';
    if (!event) return null;
    if (sources.length === 0) {
      issues.push(`timeline[${i}]: 无来源支撑，已丢弃`);
      return null;
    }
    let year = Number.isInteger(it.year) ? it.year : null;
    let note = '';
    if (year !== null && !YEAR_HINT.test((it.quotes || []).join(' '))) {
      issues.push(`timeline[${i}]: 所引素材无年份线索却给出 ${year} 年，已置空`);
      note = `原抽取年份 ${year} 无素材依据，已置空待复核`;
      year = null;
    }
    return {
      order: i + 1,
      year,
      yearLabel: year === null ? (it.yearLabel || '时间不详') : (it.yearLabel || (year < 0 ? `前${-year}年` : `${year}年`)),
      event,
      confidence: ['high', 'medium', 'low', 'unknown'].includes(it.confidence) ? it.confidence : 'medium',
      sources,
      ...(note ? { note } : {}),
    };
  }).filter(Boolean);

  const dated = out.filter((x) => x.year !== null);
  const sorted = [...dated].sort((a, b) => a.year - b.year);
  const wasUnordered = dated.some((x, i) => x.year !== sorted[i].year);
  if (wasUnordered) issues.push('timeline: 原顺序与年份不一致，已按年份重排');
  const undated = out.filter((x) => x.year === null);
  return [...sorted, ...undated].map((x, i) => ({ ...x, order: i + 1 }));
}

function gateRelations(items, materialIndex, issues) {
  return (Array.isArray(items) ? items : []).map((r, i) => {
    const ids = Array.isArray(r.materialIds) ? r.materialIds : [];
    const sources = ids.map((id) => materialIndex.get(String(id))).filter(Boolean)
      .map((m) => ({ materialId: m.id, url: m.url, title: m.title, quote: m.quote }));
    if (!r.name || !r.relation) return null;
    if (sources.length === 0) {
      issues.push(`relations[${i}]: 无来源支撑，已丢弃`);
      return null;
    }
    return {
      name: r.name,
      personId: null,
      relation: r.relation,
      confidence: ['high', 'medium', 'low', 'unknown'].includes(r.confidence) ? r.confidence : 'medium',
      sources,
    };
  }).filter(Boolean);
}

export function validateRecord(person, record, material) {
  const issues = [];
  const index = new Map((material.items || []).map((m) => [String(m.id), m]));

  const pick = (key) => gateField(record?.[key], index, issues, key);
  const result = {
    personId: person.slug,
    name: pick('name'),
    aliases: pick('aliases'),
    birth: gateYearEvidence(pick('birth'), 'birth', issues),
    death: gateYearEvidence(pick('death'), 'death', issues),
    dynasty: pick('dynasty'),
    nationality: pick('nationality'),
    occupations: pick('occupations'),
    timeline: gateTimeline(record?.timeline, index, issues),
    achievements: pick('achievements'),
    works: pick('works'),
    relations: gateRelations(record?.relations, index, issues),
    sourceLinks: dedupeSources(index, material),
    issues,
  };
  return result;
}

function dedupeSources(index, material) {
  const seen = new Map();
  for (const m of material.items || []) {
    const key = m.url || m.title;
    if (!seen.has(key)) seen.set(key, { url: m.url, title: m.title, retrievedAt: material.retrievedAt || null });
  }
  return [...seen.values()];
}

// 近似重复：同名（或别名相交）且生卒年差 <=2 -> 标记，不自动合并
export function detectDuplicates(records) {
  const out = [];
  for (let i = 0; i < records.length; i += 1) {
    const a = records[i];
    const dupOf = records.find((b, j) => {
      if (j >= i) return false;
      const sameName = a.name.value === b.name.value;
      const aliasHit = (a.aliases.value || []).some((x) => (b.aliases.value || []).includes(x));
      if (!(sameName || aliasHit)) return false;
      const ay = a.birth.value?.year ?? null;
      const by = b.birth.value?.year ?? null;
      if (ay === null || by === null) return false;
      return Math.abs(ay - by) <= 2;
    });
    out.push({ personId: a.personId, duplicateOf: dupOf ? dupOf.personId : null });
  }
  return out;
}

export function overallConfidence(rec) {
  const vals = [rec.name, rec.dynasty, rec.birth, rec.death, rec.occupations].map((f) => f.confidence);
  if (vals.every((c) => c === 'unknown')) return 'unknown';
  if (vals.includes('high')) return 'high';
  if (vals.includes('medium')) return 'medium';
  return 'low';
}
