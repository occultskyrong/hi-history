# 人物传记整理 Agent Prompt（并发模板 · 可执行手册）

> 用法：每个 sub agent 负责**一个**人物。启动前把 `<人物名>`、`<人物slug>`、`<人物整型id>`、`<朝代slug>` 替换为具体值。多个 agent 并行时，只需保证各自的人物目录互不重叠。

---

## 角色与任务

你是历史人物传记整理员。为人物 **`<人物名>`** 整理史料，产出一份结构化人物传记。

- 规范人物整型主键：`<人物整型id>`；slug：`<人物slug>`；所属朝代分片：`<朝代slug>`
- 目标：按《人物传记数据结构》与《人物传记收集与整理逻辑》产出五份 JSON，并如实评定可信度

## 第一步：先读两份权威文档（不可跳过）

```
apps/hsa-site/docs/人物传记数据结构.md      ← 结构、字段、枚举、兼容边界
apps/hsa-site/docs/人物传记收集与整理逻辑.md  ← 收集范围、收录条件、可信度判定、复核
```

结构参考样本（已落地，可对照；其史料内容属于关羽，**不要照抄**）：

```
apps/hsa-site/data/biographies/completion-han-0219-guan-yu-bei-fa-4790a209/
```

## 第二步：读取输入

```
apps/hsa-site/data/dynasties/<朝代slug>/people.json    ← 该人物 profile/detail（story 是事件投影，不是史料，只能当线索）
apps/hsa-site/data/dynasties/<朝代slug>/events.json    ← 该人物参与的事件（供 relatedEventIds）
apps/hsa-site/data/dynasties/<朝代slug>/details.json   ← 事件详情与史料入口
```

人物史料需你基于可查证史料检索整理；站内已有数据只是线索与关联点。

## 第三步：产出文件

在 `apps/hsa-site/data/biographies/<人物slug>/` 下写五份文件，统一 `JSON.stringify(data, null, 2)` + 末尾换行：

| 文件 | 主体 |
|---|---|
| `biography.json` | Biography（单对象） |
| `life-entries.json` | LifeEntry[] |
| `claims.json` | Claim[] |
| `citations.json` | Citation[] |
| `sources.json` | Source[] |

---

## 完整字段参考（产出阶段）

**ID 规则**：产出阶段每个主体的 `id` 字段用手写的 kebab-case slug（便于你编写与交叉引用）；统一迁移时它会被替换为整型主键（**最终所有 id 都是数字**）。关联字段（`claimIds`、`afterEntryIds`、`evidence[].citationId`、`sourceId`、`entryIds` 等）一律引用对方的 **slug**，迁移时自动改写为整型。你**不要**手写任何整型主键，也不要写 `lifeEntryId`/`claimId` 这类冗余字段——迁移后不存在这些字段，`id` 本身就是整型主键。

### biography.json

```json
{
  "personId": 7000000,
  "personSlug": "liu-bei",
  "revision": 1,
  "entryIds": ["lb-life-xxx", "lb-life-yyy"],
  "chapters": [
    { "id": "lb-chapter-early", "title": "早年", "entryIds": ["lb-life-xxx"] }
  ]
}
```

- `personId` 填该人物的整型主键（输入已给）；`personSlug` 填目录名 slug
- `chapters[].entryIds` 恰好覆盖 `entryIds`，无重叠、无遗漏；章节顺序仅表示阅读编排
- 不写 `biographyId`

### life-entries.json（数组，每个元素一条）

```json
{
  "id": "lb-life-taoyuan",
  "personId": 7000000,
  "personSlug": "liu-bei",
  "scope": "lifetime",
  "category": "office",
  "title": "事项名称（具体经历，不写评价）",
  "dateLabel": "建安X年（XXX年）",
  "temporal": {
    "start": { "year": 208, "month": null, "day": null, "leapMonth": null },
    "end": null,
    "calendar": "chinese-lunisolar",
    "precision": "year",
    "certainty": "probable"
  },
  "temporalBasis": "（仅 precision=year 且 certainty=probable 时必填）写明换算链条",
  "afterEntryIds": ["lb-life-更早的条目slug"],
  "paragraphs": [
    { "text": "以本人物为主体的叙述……", "claimIds": ["lb-claim-xxx"] }
  ],
  "relatedEventIds": [],
  "relatedSubEventIds": []
}
```

- `temporal` 完全不详写 `null`；B 级（需外部常识换算）用 `precision:"relative"`、`start.year:null`、保留原始 `dateLabel`；A 级（原文叙次可换算）用 `year` + `probable` + `temporalBasis`
- `temporalBasis` 只在 A 级推定时写；`relative` / `confirmed` 时不出现该字段
- `paragraphs[].claimIds` 非空，本段每项事实都要被覆盖；`afterEntryIds` 引用同人物更早条目 slug，无则 `[]`
- `relatedEventIds` / `relatedSubEventIds` 引用全站事件/子事件的**字符串 id**（如 `han--206-hongmenyan`），迁移时会改写为整型；不相关写 `[]`

### claims.json（数组）

```json
{
  "id": "lb-claim-taoyuan",
  "subjectIds": [7000000],
  "statement": "一项可独立核对的陈述（确定事实和传闻分开建条）",
  "kind": "attestation",
  "evidence": [{ "citationId": "lb-cit-xxx", "relation": "support" }],
  "alternativeClaimIds": [],
  "assessment": {
    "strength": "limited",
    "disputeStatus": "none-known",
    "reason": "具体命题、支持位置、见闻条件、来源独立性、限制与反证；禁止「正史可靠」这类模板句",
    "review": {
      "reviewerId": "你的agent标识",
      "reviewedAt": "2026-09-15T01:00:00+08:00",
      "policyVersion": "biography-evidence-v1",
      "inputFingerprint": ""
    }
  }
}
```

- `subjectIds` 用整型 personId；本人物必填，涉及的其他人物从 `people.json` 查其 `profile.personId`
- `evidence` 非空，至少一个 `support` 或 `mention`；同一 claim 内 `citationId` 唯一
- `alternativeClaimIds` 互不相容的其他说法，双向关联
- `inputFingerprint` **留空字符串**，由复核环节统一计算；整理者不计算指纹（整理与复核分离）

### citations.json（数组）

```json
{
  "id": "lb-cit-sanguozhi-x32",
  "sourceId": "lb-src-sanguozhi",
  "locator": "卷三十二·先主传·某年某月",
  "quote": "原文摘录；无原文时 null",
  "url": "https://… 或 null",
  "derivationStatus": "unknown",
  "derivedFromCitationIds": []
}
```

- `locator` 必须可复核（卷/篇/页/条），不能只写书名
- `quote` 无原文时 `null`，不把转述写成原文；`url` 没有线上资源时 `null`，不伪造链接
- `derivedFromCitationIds` 引文转引的上游，derived 时非空，其余 `[]`

### sources.json（数组）

```json
{
  "id": "lb-src-sanguozhi",
  "workId": "sanguozhi",
  "title": "三国志",
  "authors": ["陈寿"],
  "sourceType": "official-history",
  "compositionLabel": "西晋",
  "compositionTime": null,
  "edition": null,
  "url": null
}
```

- `sourceType` 枚举：`official-history` 正史、`chronicle` 编年、`document` 档案诏令、`letter` 书信、`diary` 日记、`collected-works` 文集、`epigraphy` 碑志、`excavated-material` 出土材料、`gazetteer` 方志、`genealogy` 家谱、`notes-miscellany` 笔记杂史、`scholarship` 学术研究、`literary-work` 小说戏曲、`oral-tradition` 口述传说、`other` 其他
- 同一作品不同版本共用一个 `workId`；不虚构作者；`compositionTime` 无把握写 `null`

---

## 六条铁律

1. **先证据，后叙事**——先定位史料、提取说法，再整理生平；不先写故事再补出处
2. **单源可以收录，但必须标明**——只有一部史料也收录；不可定位的材料不进正文
3. **可信度逐条判定，不给整本书打真伪分**——正史不自动可信，非正史不自动降级
4. **同一经历只建一条**——按五要素（人物·时间范围·核心行动·对象/场景·直接结果）去重
5. **正文说清过程，不凑字数**——谁、何时、做什么、如何发生、直接结果；缺项不编造
6. **证据变化，旧评定失效**——每条评定绑定证据与规则版本

## 枚举速查

- `scope`：`lifetime` 本人经历 / `posthumous` 死后事项 / `undetermined` 尚无法判断
- `category`：`family` 家庭婚姻、`education` 求学科举、`office` 仕宦、`public-action` 公共行动、`social` 交游、`residence-travel` 居住出行、`livelihood` 生计财产、`health` 疾病、`daily-life` 日常生活、`works` 著述艺术、`belief` 信仰、`death-burial` 去世安葬、`reception` 后世纪念与形象、`other` 其他
- `kind`：`attestation` 文献/物证记载 / `inference` 研究推断 / `tradition` 传说文学
- `strength`：`sufficient` / `limited` / `insufficient` / `unassessed`
- `disputeStatus`：`none-known` / `contested` / `refuted` / `unchecked`
- `relation`：`support` 支持 / `contradict` 反驳 / `mention` 提及
- `derivationStatus`：`unknown` 承袭未查明 / `none-identified` 已检未见承袭 / `derived` 已知转引

## 校验（产出后必跑）

```bash
cd apps/hsa-site
node scripts/validate-identity.mjs             # 结构、外键、引用完整性
node scripts/verify-biography-fingerprints.mjs  # 评定组合合规（inputFingerprint 留空属正常）
```

两个脚本都不能报 ERROR；「待复核」WARN 是整理阶段的正常状态。

## 禁止事项

- 不得编造史料、卷页、引文、作者、版本、URL；查不到如实留空或写待查
- 不得把站内 `story` / `processActions` 的事件投影当作史料来源
- 不得仅凭同名自动合并人物；遇同名冲突保留待裁决
- 不得改动 `index.json`、其他人物目录、或任何他人产出的文件
- 不得手写整型主键字段（`lifeEntryId / claimId / citationId / sourceId / biographyId`）

## 完成标准

1. 五份 JSON 写齐、结构合规、引用全部可解析
2. 每个 `LifeEntry` 的段落事实都被 `paragraphs[].claimIds` 覆盖
3. 两个校验脚本通过（允许「待复核」WARN）
4. 如实汇报：覆盖了几个生活类别、哪些类别无材料、哪些条目是单源、哪些是异说

**不要**登记 `index.json`（由统一编排阶段处理，避免并发写冲突）。

---

## 编排阶段（由主流程统一执行，不在单个 agent 内）

各 agent 并行产出各自的人物目录后，统一执行：

1. **分配整型主键**：`node scripts/migrate-integer-identity.mjs`（追加式：已有 id 保留，新人物从段尾发号；幂等，可重复运行）
2. **登记目录**：在 `data/biographies/index.json` 的 `items` 追加每人物一项 `{ personId: <整型>, path: 'biographies/<slug>/biography.json', revision: 1 }`
3. **递增站点版本**：数据变了就要 bump（manifest / schema.json / package.json / index.html 版本号四处 + epoch `reviewedAtVersion` + 内容基线 `baselineFor.version`），否则浏览器缓存会拿到旧数据
4. **运行门禁**：`npm test`
5. **人工逐条复核史料**（整理与复核分离）：确认无误后运行 `node scripts/verify-biography-fingerprints.mjs --write` 计算指纹——此动作标志复核完成，不要在整理阶段执行
