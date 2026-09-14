import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const WRITE = process.argv.includes('--write');

const BANNED = /本条|这里只|不把|不能把|由此(?:可见|说明|认为|推断)|这说明|意味着|具有重要意义|此后仍需|不是.{0,40}而是|并非.{0,40}而是/u;
const META_SENTENCE = /本条|这里只|不把|不能把/u;
const BOILERPLATE = [
  /事件持续发展。?/gu,
  /后续发展见相关记载。?/gu,
  /事件对当时政局产生了直接影响，后续发展纳入相关军政进程。?/gu,
  /在此之前，相关各方已在政治、军事或外交层面进行了长期的互动与博弈。?/gu,
  /这一事件直接改变了当时的力量对比和政治格局。?/gu,
  /相关政策或军事态势延续了其影响，后续数年内相关各方围绕此事仍有持续互动。?/gu
];

const FACTUAL_REPLACEMENTS = {
  'five-dynasties-0911-li-cunxu-baixiang': {
    summary: '911年正月，晋王李存勖应赵王王镕求援进至柏乡。周德威、史建瑭和李嗣源以骑兵逼近梁营诱其出战，双方转战至高邑南、野河桥一带；晋军守住桥头后从两翼夹击，王景仁、韩勍等率残部撤走。',
    chronology: [
      {
        marker: '910年十二月',
        title: '后梁军进驻柏乡',
        text: '后梁命王景仁统兵进攻赵地，军队在柏乡扎营；赵王王镕向河东求援，李存勖随后亲自率军与周德威所部会合。'
      },
      {
        marker: '911年正月',
        title: '晋军逼营诱战',
        text: '柏乡附近缺少刍草，晋军游骑不断截击后梁军的樵采。周德威与史建瑭、李嗣源率三千骑逼近梁营挑战，王景仁、韩勍率军出营追击，战线向高邑南推进。'
      },
      {
        marker: '911年正月',
        title: '野河桥争夺',
        text: '李存璋把步兵列于野河岸边，后梁军争夺桥道，镇州、定州步兵一度难以支撑；李建及率二百人持枪迎战，阻止梁军越桥，使晋军主阵得以整列。'
      },
      {
        marker: '911年正月',
        title: '晋军夹击梁军',
        text: '两军从巳时战至午后，周德威判断梁军开始后撤，晋军随即推进；李嗣源、史建瑭等部从侧面突击，后梁军阵溃，王景仁、韩勍、李思安等率少数骑兵撤离。'
      }
    ],
    evidence: [
      {
        title: '《旧五代史·庄宗纪一》卷27',
        url: 'https://zh.wikisource.org/zh-hans/舊五代史/卷27'
      },
      {
        title: '《新五代史·唐本纪第五》卷5',
        url: 'https://zh.wikisource.org/zh-hans/新五代史/卷05'
      },
      {
        title: '《资治通鉴·后梁纪二》卷267',
        url: 'https://zh.wikisource.org/zh-hans/資治通鑑/卷267'
      }
    ]
  }
};

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const unique = (values) => [...new Set(values || [])];

function splitSentences(text) {
  return String(text ?? '').match(/[^。！？!?]+[。！？!?]?/gu)?.map((part) => part.trim()).filter(Boolean) || [];
}

function cleanText(text) {
  let value = String(text ?? '');
  for (const pattern of BOILERPLATE) value = value.replace(pattern, '');
  const sentences = splitSentences(value).map((sentence) => {
    if (META_SENTENCE.test(sentence)) return '';
    // 保留“而是”后的既有事实，删除带有编辑判断的对比框架。
    sentence = sentence.replace(/(?:不是|并非)[^。！？!?；;]{0,100}而是/gu, '');
    // “并非同时完成”是事实表述而非编辑说明；改为同义的时间关系陈述，避免保留否定评价框架。
    sentence = sentence.replace(/并非同时完成/gu, '分阶段完成');
    sentence = sentence.replace(/而不是/gu, '并未');
    sentence = sentence.replace(/而并非/gu, '但未');
    sentence = sentence.replace(/由此(?:可见|说明|认为|推断)|这说明|意味着|此后仍需|具有重要意义/gu, '');
    return sentence.replace(/[；;]{2,}/gu, '；').trim();
  }).filter(Boolean);
  const deduped = [];
  for (const sentence of sentences) {
    if (!deduped.includes(sentence)) deduped.push(sentence);
  }
  return deduped.join('').replace(/^[，、；;。]+|[，、；;]+$/gu, '').trim();
}

function projectStory(event) {
  const projection = {
    id: event.id,
    year: event.year,
    date: event.date,
    temporal: event.temporal,
    afterEventIds: event.afterEventIds,
    title: event.title,
    summary: event.summary,
    people: event.people,
    places: event.places,
    topics: event.topics,
    sourceCount: event.sourceCount,
    major: event.major,
    kind: event.kind
  };
  if (event.kind === 'process') projection.processCount = event.processCount;
  if (event.regimeIds) projection.regimeIds = event.regimeIds;
  return projection;
}

const manifest = await readJson(path.join(DATA_ROOT, 'manifest.json'));
const shards = new Map();
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const [events, details, processes] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json'))
  ]);
  shards.set(dynasty.id, { root, events, details, processes });
}

const eventById = new Map();
for (const shard of shards.values()) for (const event of shard.events) eventById.set(event.id, event);

const report = {
  mode: WRITE ? 'write' : 'dry-run',
  summaryEventsChanged: [],
  detailEventsChanged: [],
  storyRowsChanged: 0,
  peopleFilesChanged: [],
  residual: [],
  skippedEmpty: [],
  blockedEvents: []
};

for (const [dynastyId, shard] of shards) {
  for (const event of shard.events) {
    const factualReplacement = FACTUAL_REPLACEMENTS[event.id];
    if (factualReplacement) {
      if (event.summary !== factualReplacement.summary) {
        event.summary = factualReplacement.summary;
        report.summaryEventsChanged.push({ dynastyId, id: event.id });
      }
      const detail = shard.details[event.id];
      if (!detail) throw new Error(`${dynastyId}/${event.id}: detail missing`);
      const nextDetail = {
        ...detail,
        chronology: factualReplacement.chronology,
        evidence: factualReplacement.evidence
      };
      if (JSON.stringify(detail) !== JSON.stringify(nextDetail)) {
        shard.details[event.id] = nextDetail;
        report.detailEventsChanged.push({ dynastyId, id: event.id });
      }
      event.sourceCount = factualReplacement.evidence.length;
      continue;
    }
    const summaryHit = BANNED.test(event.summary || '');
    const nextSummary = summaryHit ? cleanText(event.summary) : event.summary;
    const detail = shard.details[event.id];
    const process = shard.processes[event.id];
    const originalDetailText = process
      ? (process.subevents || []).map((item) => item.narrative || '').join('')
      : (detail?.chronology || []).map((item) => item.text || '').join('');
    const detailHit = BANNED.test(originalDetailText);
    const nextNarratives = process
      ? (process.subevents || []).map((item) => cleanText(item.narrative))
      : (detail?.chronology || []).map((item) => cleanText(item.text));
    const emptySummary = summaryHit && !nextSummary;
    const emptyDetail = detailHit && nextNarratives.some((value) => !value);
    if (emptySummary || emptyDetail) {
      report.blockedEvents.push({ dynastyId, id: event.id, fields: [emptySummary ? 'summary' : '', emptyDetail ? 'detail' : ''].filter(Boolean) });
      report.skippedEmpty.push(...[
        emptySummary ? { dynastyId, id: event.id, field: 'summary' } : null,
        emptyDetail ? { dynastyId, id: event.id, field: 'detail' } : null
      ].filter(Boolean));
      continue;
    }
    if (summaryHit && nextSummary !== event.summary) {
      event.summary = nextSummary;
      report.summaryEventsChanged.push({ dynastyId, id: event.id });
    }
    let detailChanged = false;
    if (detailHit && process) {
      for (const [index, subevent] of (process.subevents || []).entries()) {
        const next = nextNarratives[index];
        if (next !== subevent.narrative) {
          subevent.narrative = next;
          detailChanged = true;
        }
      }
    } else if (detailHit && detail?.chronology) {
      for (const [index, step] of detail.chronology.entries()) {
        const next = nextNarratives[index];
        if (next !== step.text) {
          step.text = next;
          detailChanged = true;
        }
      }
    }
    if (detailChanged) report.detailEventsChanged.push({ dynastyId, id: event.id });
  }
}

for (const [dynastyId, shard] of shards) {
  for (const event of shard.events) {
    if (report.blockedEvents.some((item) => item.dynastyId === dynastyId && item.id === event.id)) continue;
    if (BANNED.test(event.summary || '')) report.residual.push({ dynastyId, id: event.id, field: 'summary', text: event.summary });
    const process = shard.processes[event.id];
    const body = process
      ? (process.subevents || []).map((item) => item.narrative || '').join('')
      : (shard.details[event.id]?.chronology || []).map((item) => item.text || '').join('');
    if (BANNED.test(body)) report.residual.push({ dynastyId, id: event.id, field: 'detail' });
  }
}

if (WRITE && !report.residual.length) {
  for (const [dynastyId, shard] of shards) {
    const changedEvents = report.summaryEventsChanged.some((item) => item.dynastyId === dynastyId);
    const changedDetails = report.detailEventsChanged.some((item) => item.dynastyId === dynastyId);
    if (changedEvents) await writeJson(path.join(shard.root, 'events.json'), shard.events);
    if (changedDetails) {
      await writeJson(path.join(shard.root, 'details.json'), shard.details);
      await writeJson(path.join(shard.root, 'processes.json'), shard.processes);
    }
  }

  for (const [dynastyId, shard] of shards) {
    const file = path.join(shard.root, 'people.json');
    const people = await readJson(file);
    let changed = false;
    for (const person of Object.values(people)) {
      for (const story of person.story || []) {
        const event = eventById.get(story.id);
        if (!event) continue;
        const next = projectStory(event);
        if (JSON.stringify(story) !== JSON.stringify(next)) {
          Object.assign(story, next);
          report.storyRowsChanged += 1;
          changed = true;
        }
      }
    }
    if (changed) {
      await writeJson(file, people);
      report.peopleFilesChanged.push(dynastyId);
    }
  }
}

if (report.residual.length) {
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify(report, null, 2));
}
