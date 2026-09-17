// LongCat 抽取器：function calling 强制结构化输出；只依据检索器提供的素材，禁止使用素材外知识。
import { readFileSync } from 'node:fs';
import path from 'node:path';

const home = process.env.HOME || '';

function loadModelConfig(cfg) {
  const file = cfg.configPath.replace(/^~/, home);
  const list = JSON.parse(readFileSync(file, 'utf8'));
  const model = list.find((m) => m.id === cfg.id);
  if (!model) throw new Error(`models.json 中未找到模型 ${cfg.id}`);
  if (model.supportsToolCall === false) throw new Error(`模型 ${cfg.id} 未启用工具调用，无法强制结构化输出`);
  return model;
}

const field = (valueSchema, desc) => ({
  type: 'object',
  description: desc,
  required: ['value', 'confidence', 'materialIds'],
  properties: {
    value: valueSchema,
    confidence: { type: 'string', enum: ['high', 'medium', 'low', 'unknown'] },
    materialIds: { type: 'array', items: { type: 'string' }, description: '支撑该字段的素材 id（如 m1）；无依据必须为空数组' },
    quotes: { type: 'array', items: { type: 'string' }, description: '素材中直接支撑该字段的原文片段，须与素材一字不差' },
    note: { type: 'string', description: '冲突说明、推理链或缺失原因' },
  },
});

const dateObj = {
  type: ['object', 'null'],
  properties: {
    year: { type: ['integer', 'null'], description: '公元前用负数，如 -231；不详为 null' },
    precision: { type: 'string', enum: ['year', 'month', 'day', 'unknown'] },
    label: { type: 'string' },
  },
};

export const TOOL = {
  type: 'function',
  function: {
    name: 'emit_person_record',
    description: '依据所给素材输出结构化人物记录。禁止使用素材之外的知识；无依据的字段 value 置空、confidence 置 unknown、materialIds 置空。',
    parameters: {
      type: 'object',
      required: ['name', 'dynasty', 'occupations', 'timeline', 'relations', 'achievements', 'works'],
      properties: {
        name: field({ type: ['string', 'null'] }, '姓名'),
        aliases: field({ type: 'array', items: { type: 'string' } }, '别名、字、号、谥号'),
        birth: field(dateObj, '出生日期'),
        death: field(dateObj, '去世日期'),
        dynasty: field({ type: ['string', 'null'] }, '朝代或政权'),
        nationality: field({ type: ['string', 'null'] }, '国别'),
        occupations: field({ type: 'array', items: { type: 'string' } }, '职业身份'),
        timeline: {
          type: 'array',
          description: '生平时间线，按时间先后排列',
          items: {
            type: 'object',
            required: ['event', 'confidence', 'materialIds'],
            properties: {
              year: { type: ['integer', 'null'] },
              yearLabel: { type: 'string' },
              event: { type: 'string' },
              confidence: { type: 'string', enum: ['high', 'medium', 'low', 'unknown'] },
              materialIds: { type: 'array', items: { type: 'string' } },
              quotes: { type: 'array', items: { type: 'string' } },
            },
          },
        },
        achievements: field({ type: 'array', items: { type: 'string' } }, '主要成就'),
        works: field({ type: 'array', items: { type: 'string' } }, '代表作品'),
        relations: {
          type: 'array',
          description: '相关人物关系',
          items: {
            type: 'object',
            required: ['name', 'relation', 'confidence', 'materialIds'],
            properties: {
              name: { type: 'string' },
              relation: { type: 'string' },
              confidence: { type: 'string', enum: ['high', 'medium', 'low', 'unknown'] },
              materialIds: { type: 'array', items: { type: 'string' } },
              quotes: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};

function buildPrompt(person, material) {
  const blocks = material.items
    .map((m) => `[${m.id}] 出处：${m.title}${m.url ? `（${m.url}）` : ''}\n原文：${m.quote}`)
    .join('\n\n');
  return `请为人物「${person.name}」抽取结构化记录。

可用素材（只能依据以下素材，禁止使用你自己记忆中的任何信息）：

${blocks || '（无素材）'}

要求：
1. 每个字段必须有 materialIds 与 quotes 支撑；素材中没有的字段，value 置空（数组置 []）、confidence 置 "unknown"、materialIds 置 []。
2. quotes 必须与素材原文一字不差地出现，不得改写字句。
3. 公元前年份用负数，如 -231 表示公元前 231 年。
4. 时间线按时间先后排列；无法确定年份的条目 year 置 null 并在 yearLabel 写"时间不详"。
5. 来源冲突时，取更有据者并在 note 写明冲突，confidence 降为 low。
6. **年份必须来自素材明文**：只有素材里出现纪年（如"漢二年""漢元年十月""前196年"）才可填 year；若素材只有月日（如"四月甲辰"）或无纪年，year 必须置 null，严禁凭常识补年份。
7. relations.relation 必须是简短关系词（如：父、母、君主、部将、举荐者、同僚、对手、敵將），不要把整句原文填进去；具体事迹可放在 quotes。
8. 姓名：素材中"姓某氏""名某""字某"即为姓名/别名依据，可据此填写，不要因为用的是称谓就置空。`;
}

// 模型偶尔在 arguments 后附带多余文本或多拼一段 JSON，这里做括号配对的稳健提取
function parseArgs(text) {
  const raw = String(text || '').trim();
  try { return JSON.parse(raw); } catch { /* 落到稳健提取 */ }
  const start = raw.indexOf('{');
  if (start < 0) throw new Error('arguments 中未找到 JSON 起始');
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const slice = raw.slice(start, i + 1);
        try { return JSON.parse(slice); } catch { break; }
      }
    }
  }
  throw new Error(`无法解析 arguments：${raw.slice(0, 120)}`);
}

async function callOnce(model, cfg, messages, signal) {
  const body = {
    model: model.id,
    messages,
    tools: [TOOL],
    tool_choice: { type: 'function', function: { name: 'emit_person_record' } },
    temperature: cfg.temperature ?? 0,
    max_tokens: cfg.maxTokens ?? 4000,
  };
  const res = await fetch(model.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${model.apiKey}` },
    body: JSON.stringify(body),
    signal,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${text.slice(0, 200)}`);
    err.status = res.status;
    err.retryAfter = res.headers.get('retry-after');
    throw err;
  }
  const json = JSON.parse(text);
  const msg = json.choices?.[0]?.message || {};
  if (msg.tool_calls?.length) {
    const args = msg.tool_calls[0].function?.arguments;
    if (!args) throw new Error('工具调用缺少 arguments');
    return parseArgs(args);
  }
  if (msg.content) {
    // 降级：模型未走工具调用时，尝试从纯文本中解析 JSON
    const match = String(msg.content).match(/\{[\s\S]*\}/);
    if (match) return parseArgs(match[0]);
  }
  const why = `响应中无可用结果（finish_reason=${json.choices?.[0]?.finish_reason || '未返回'}，usage=${JSON.stringify(json.usage || null)}，content=${String(msg.content || '').slice(0, 80)}）`;
  const err = new Error(why);
  err.retryable = true;
  throw err;
}

// dryRun：不发请求，直接按素材返回 unknown 骨架，用于验证调度逻辑
function dryRunRecord(person) {
  const f = (v = null) => ({ value: v, confidence: 'unknown', materialIds: [], quotes: [], note: 'dry-run 未调用模型' });
  return {
    name: f(person.name), aliases: f([]), birth: f(null), death: f(null),
    dynasty: f(person.dynasty ?? null), nationality: f(null), occupations: f([]),
    timeline: [], achievements: f([]), works: f([]), relations: [],
  };
}

export async function extract(person, material, cfg, { signal, dryRun = false } = {}) {
  if (dryRun) return { record: dryRunRecord(person), raw: null, usage: null };
  const model = loadModelConfig(cfg);
  const messages = [
    { role: 'system', content: '你是严谨的人物信息抽取器，只依据用户提供的素材工作，绝不编造。' },
    { role: 'user', content: buildPrompt(person, material) },
  ];
  const record = await callOnce(model, cfg, messages, signal);
  return { record, raw: null, usage: null };
}
