# HSA 静态史料站协作规范

本文件适用于 `apps/hsa-site/` 及其全部子目录。仓库根目录的 `AGENTS.md`、分支与授权规则继续有效；发生冲突时，以范围更广且约束更严格的规则为准。

## 1. 站点定位与不变量

HSA 是只读的中国历史史料浏览站，不是百科全书正文、历史评论专栏或可写业务系统。站点按“朝代 → 时期 → 年 → 事件”组织事件，并提供人物资料、过程事件、子事件和史料入口。

以下不变量不得破坏：

1. JSON 是历史内容的权威数据源；HTML 只负责结构、样式、交互和加载。
2. 史实正文只写可由所列史料支撑的内容，不加入编辑评价、总结口号或范围说明。
3. 大型事件必须按时间或阶段拆成过程与子事件；不能用一句话替代多年、多方参与的过程。
4. 人物资料必须回到事件或独立人物史料，不能把事件全文复制成人物“生平”。
5. 数据按朝代分片并按需加载；不得重新合并成运行时一次性读取的全量对象。
6. 本站没有登录、服务端 API、在线数据库或写回能力。不得在静态入口中暗中加入这些能力。
7. 结构校验只能证明 JSON 可解析和关联完整，不能证明历史事实正确；历史准确性必须另有来源复核。

## 2. 当前实现状态

当前本地数据清单版本为 `0.67.0`，数据结构为 `schemaVersion: 4`；此版本尚未发布：

- 18 个朝代或并立政权分组；
- 1645 个事件和 1645 份事件详情；
- 42 个过程事件、264 个子事件；
- 2299 个朝代分片人物，加 2 个共享人物，全站共 2301 人；
- 74 个 JSON：1 个清单、18 × 4 个朝代分片、1 个共享人物分片。

`schemaVersion: 4` 已把正式朝代区间、资料覆盖区间和时期关系写入清单契约，并禁止迁移器根据事件最早或最晚年份反向扩张正式时期。三国分片的起点固定为 220 年；原存于该分片的 195—219 年事件已迁入汉分片并完成同义事件归并。周分片中四条秦国前史事件已迁入秦分片并修正锚点年。五代十国正式区间从 907 年起，902—906 年明确标为唐末前史。`0.67.0` 以“时间、主体、核心行动、对象、直接结果”执行全库事件身份审计，并用宽窄叙述事实包含度和过程子事件包含度补足同一事件的召回：当前累计归并 144 组同一史实、错年重复或重复聚合卡；另有 95 组相似但经逐条复审应保留的事件，其中 44 组为同一过程的不同阶段、30 组为相邻因果事件、21 组为不同发生。保留关系必须同时绑定双方内容指纹、`five-factor-containment-v2` 策略版本、复审 epoch 和五要素证据，内容、策略或 epoch 变化后旧裁决自动失效。跨分片事件迁移必须同步目标分片人物投影和故事引用，并清理源分片的无依据投影。结构校验只证明字段、引用、时间锚点、顺序图、归属、事件身份决策和派生投影自洽。全库内容审计仍有 124 条单一史料作品事件、676 条短摘要、328 条摘要/详情完全重复、494 条高重复详情、61 条待复核详情、188 个短子事件、1000 个占位证据位置、38 个 chronology 缺字段位置、444 个人物页可见性缺口、715 个废弃子事件字段位置和 198 个评分元数据缺项，空主题数组已归零；另有 9 个重复证据 URL 与 30 个模板化详情位置。人物双向行动投影、人物 ID/显示名冲突以及摘要、过程概述和详情中的已识别禁用编辑表述当前均为 0。上述问题的位置、测量值及相关正文、证据和关系指纹与当前 `0.67.0` 精确基线绑定；任何修复、恶化、新增、同位置改写或原位复发都要求显式更新并审查基线。未经逐条补证前不得表述为历史准确性或内容规范通过。

`0.67.0` 已逐条复审保留关系：累计同一发生归并 144 组；现存 95 组保留关系（44 阶段、30 因果、21 不同发生）。每条保留关系必须同时绑定内容指纹、`five-factor-containment-v2`、当前 `reviewEpoch` 和结构化五要素 `reviewEvidence`（时间、人物、行动、对象/地点、结果及各端已列史料题名）。任一内容、策略或 epoch 变化会被 `audit-event-identity.mjs` 计入 stale backlog 并使审计失败，未裁决 candidate 同样使审计失败，不能由 `candidateCount=0` 隐藏。该门禁只验证裁决时效与结构一致性，不等于外部史料复核。

当前 `index.html` 使用原生 HTML、CSS 和 JavaScript：

- 启动时读取 `manifest.json`；
- 选择朝代时只读取该朝代的 `events.json`；
- 展开事件时才读取该朝代的 `details.json` 和 `processes.json`；
- 进入人物页时才读取该朝代的 `people.json` 和 `shared/people.json`；
- 进入数据结构页时才读取 `data/schema.json`；
- 已读取分片保存在页面内存的 `Map` 中；刷新页面后重新读取；
- URL 参数保存 `dynasty`、`period`、`view` 和 `year`；
- `localStorage` 只保存夜览模式；
- 所有 JSON 字符串按纯文本转义后渲染，不允许 JSON 携带可执行 HTML。

入口不再内嵌任何历史 JSON，也不支持直接用 `file://` 打开。`package.json` 的 `npm start` 会执行零依赖的 `node server.mjs`，默认在 `http://127.0.0.1:4173` 提供静态文件。`server.mjs` 只接受 `GET` 和 `HEAD`，只公开 `index.html` 与 `data/`，不提供 API、写入、鉴权或数据库能力。

## 3. 目录与加载边界

```text
apps/hsa-site/
├── AGENTS.md
├── docs/
│   ├── 事件数据结构.md
│   ├── 事件评分标准.md
│   └── 子事件内容标准.md
├── index.html
├── package.json
├── scripts/
│   ├── audit-content.mjs
│   ├── audit-event-identity.mjs
│   ├── content-issue-baseline.json
│   ├── contract-regression.test.mjs
│   ├── data-loading-policy.test.mjs
│   ├── dynasty-attribution.test.mjs
│   ├── event-identity-decisions.json
│   ├── event-identity.test.mjs
│   ├── migrate-schema-v4.mjs
│   ├── reconcile-event-identity.mjs
│   ├── repair-content.mjs
│   ├── temporal-utils.mjs
│   ├── temporal-utils.test.mjs
│   └── validate-schema-v4.mjs
├── server.mjs
└── data/
    ├── schema.json
    └── dynasties/
        ├── manifest.json
        ├── shared/
        │   └── people.json
        ├── xia/
        │   ├── events.json
        │   ├── details.json
        │   ├── processes.json
        │   └── people.json
        └── <dynasty-id>/
            ├── events.json
            ├── details.json
            ├── processes.json
            └── people.json
```

`manifest.json` 是导航、时期范围、版本和统计数字的入口，不承载事件正文。每个朝代目录是独立加载单元：

- `events.json`：首页需要的轻量事件摘要；
- `details.json`：普通事件的时间顺序详情与史料；
- `processes.json`：大型事件的过程、子事件和人物行动；
- `people.json`：人物实体及由事件生成的故事投影；
- `shared/people.json`：确实跨越多个朝代分片且不应重复维护的人物。

运行文件职责：

- `package.json`：声明站点版本、Node.js 版本下限、`npm start` 和零依赖数据校验命令；不得增加与静态阅读无关的依赖或构建链；
- `server.mjs`：本地静态文件启动器，不是业务后端；不得加入数据写回、登录或隐式代理；
- `index.html`：不得包含 `events`、`details`、`processes` 或 `people` 的内嵌副本。
- `data/schema.json`：页面数据结构 Tab 的只读展示投影，包含数据类字段表、算分说明和重复事件检查说明；必须与当前 `schemaVersion` 和站点版本一致，不得反向覆盖权威契约文档。
- `scripts/`：零依赖的离线迁移、时序算法和校验工具；不进入浏览器运行时，不构成后端。

当前朝代 ID 为：`xia`、`shang`、`zhou`、`qin`、`han`、`three-kingdoms`、`jin-sixteen-kingdoms`、`southern-northern-dynasties`、`sui`、`tang`、`five-dynasties`、`liao`、`song`、`western-xia`、`jin`、`yuan`、`ming`、`qing`。

不得为了“方便”复制整个朝代文件、创建另一套同义 JSON，或把人物投影反向当成事件权威正文。

## 4. 数据权威关系

同一事实出现于多个文件时，按以下顺序确定权威来源：

1. `processes.json` 的子事件正文、事实与证据：大型事件的细粒度过程事实；`actorActions` 是由这些事实生成的派生投影；
2. `details.json` 的 `chronology`、`evidence`、`disputes` 和精确引文：普通事件详情；
3. `events.json`：首页摘要、筛选字段和评分；
4. `people.json` 的 `profile` 与人物专属生平信息；
5. `people.json` 的 `story`、`processActions`、`connections`：从事件与过程生成的派生投影。

派生投影不得独立改写。修改事件标题、摘要、人物或过程行动后，必须同步刷新相关人物投影。`connections.count` 仅表示共同出现次数，不表示亲密、同盟、敌对或历史影响强弱。

## 5. `manifest.json` 结构

### 5.1 根对象

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `schemaVersion` | `number` | 数据契约版本；字段含义或兼容性发生破坏性变化时递增 |
| `version` | `string` | 三段式站点/数据版本，当前处于 `0.x.x` |
| `eventCount` | `number` | 所有朝代 `events.json` 的事件总数 |
| `personCount` | `number` | 全站人物总数，包含朝代分片人物和共享人物；当前为 2299 + 2 = 2301 |
| `subEventCount` | `number` | 所有 `processes.json` 的子事件总数 |
| `sharedPeople` | `number` | `shared/people.json` 人物数 |
| `dynasties` | `Dynasty[]` | 有序的朝代/并立政权目录 |

#### 5.1.1 版本号更新规则

站点版本固定使用 `0.minor.patch`，在 1.0 前保持主版本为 `0`：

- `patch + 1`：史实文字修正、字段值修复、校验/测试加强、样式或交互缺陷修复，且不改变现有数据字段含义；
- `minor + 1, patch = 0`：新增一批朝代/事件/人物资料、增加向后兼容的页面能力，或完成可单独识别的数据里程碑；
- `schemaVersion + 1`：删除字段、改变字段含义/类型、改变 ID 或跨文件引用契约等不兼容数据变更；它与站点版本分别递增，并必须记录 ADR。

任何影响页面输出、JSON 数据或验收规则的修改，至少递增 `patch`；纯注释、尚未进入站点的方案文档可不递增。`package.json.version`、`manifest.version`、页面版本标记和内容基线 `baselineFor.version` 必须完全一致。版本递增只表示本地资料快照改变，不等于提交、推送或发布。

### 5.2 `Dynasty`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 稳定的 kebab-case 分片 ID，同时是目录名；发布后不得改名 |
| `name` | `string` | 页面显示名称；并立政权应在名称中明确范围 |
| `years` | `string` | 面向读者的完整时间范围，可表达“约”与并立延续 |
| `status` | `"published"` | 当前运行时只接受已发布分片；草稿不得混入运行时数据 |
| `counts` | `object` | `events`、`details`、`processes`、`people` 的实算数量 |
| `officialRange` | `{start,end}` | 该朝代或页面政权组正式存在的包含边界；不得由事件年份自动改写 |
| `coverageRange` | `{start,end}` | 当前分片实际覆盖的导航范围，等于首尾时期边界，可包含建国前史或同期政权延续 |
| `periods` | `Period[]` | 该分片的时期列表，必须覆盖全部事件锚点年份 |

### 5.3 `Period`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 朝代内唯一且稳定的时期 ID |
| `name` | `string` | 基于政治、战争或制度阶段的中性名称 |
| `years` | `string` | 页面显示范围 |
| `start` / `end` | `number` | 包含边界的排序范围；公元前年份用负整数，没有 0 年 |
| `relation` | `"prelude"`、`"official"` 或 `"continuation"` | 该时期相对于正式朝代区间的关系；不得跨越 `officialRange` 边界 |
| `relationLabel` | `string` | 页面短标签；正式时期为空，前史和延续必须明确显示 |
| `status` | `"published"` | 当前运行时状态 |

时期边界是导航分组，不应被描述成学界唯一分期。分片目录决定事件的权威归属；事件 ID 是稳定标识，其中已有的朝代前缀不得再用于推断归属。每个事件必须恰好落入一个时期，且时期 `relation` 必须与事件锚点年相对 `officialRange` 的位置一致。迁移器发现越界时只能迁移事件、拆分时期或明确标记前史/延续，不得修改正式区间来掩盖问题。

## 6. 事件摘要结构

`<dynasty-id>/events.json` 是 `EventSummary[]`。事件所属朝代由其唯一分片路径决定，每个事件必须有同 ID 的详情对象。完整的目标结构、归属范围、时间排序、九维评分、内容检查与事件身份计算统一见[事件数据结构](./docs/事件数据结构.md)。当前 `0.67.0` 数据已实现 `schemaVersion: 4` 的结构契约和带内容指纹、策略版本、复审 epoch、五要素证据及事实包含度的事件身份门禁；内容深度和史料互证仍按独立的精确债务基线持续收敛，不因 schema 迁移或去重自动等于通过。

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 全站唯一、非空且稳定；新 ID 使用小写 ASCII kebab-case，schema 4 对已有中文或负年旧 ID 保持兼容；不得因改标题而改 ID |
| `year` | `number` | 兼容性锚点年，必须等于 `temporal.start.year`；公元前用负数且没有 0 年 |
| `date` | `string` | 只供读者阅读的原始纪年、月日或完整时段；不得解析它来排序 |
| `temporal` | `EventTime`，schema v3+ | 结构化起止时间、历法、精度与确定性；年月日缺失时写 `null`，不得猜测 |
| `afterEventIds` | `string[]`，schema v3+ | 有史料依据但无法仅靠年月日表达的先后关系；仅表达“本事件发生在这些事件之后” |
| `title` | `string` | 可定位的事件名称，写发生了什么，不写评价 |
| `summary` | `string` | 首页事实概述；应回答谁、何时、何地、做了什么，不复制详情 |
| `people` | `string[]` | 使用人物规范显示名；别名放入人物 `otherNames` |
| `places` | `string[]` | 事件当时的历史地名；现代对应关系应明确标注为说明而非原名 |
| `topics` | `string[]` | 用于检索的主题词；schema 4 尚无全站枚举，空数组属于内容债务，新事件不得为空 |
| `sourceCount` | `number` | 独立史料作品数，必须等于详情 `evidence` 按作品名去重后的数量；同一作品的卷次或镜像 URL 不算新来源 |
| `major` | `boolean`，schema v1 可缺省 | 展示层的重要事件标记，不是历史价值判断；新建或编辑事件必须显式填写 |
| `impactScore` | `ImpactScore` | 因果与叙事检索评分，不是史实和道德评分 |
| `kind` | `"point"` 或 `"process"`，schema v3+ | 显式区分单点/短期事件与大型过程 |
| `processCount` | `number`，仅 `process` | 必须等于对应过程的 `subevents.length` |
| `regimeIds` | `string[]`，可选 | 兼容性元数据；当前无独立政权表和页面消费方，不得制造悬空 ID |

年内顺序必须由 `temporal` 与 `afterEventIds` 计算：先校验相对关系无环，再以“前置关系 → 已知月日 → 日期不详 → 稳定 ID”进行确定性拓扑排序。JSON 数组位置和 `date` 文本均不得参与排序。多年过程统一以开始年作为 `year`，完整范围写入 `temporal.start/end`；子事件使用同一个 `EventTime`，其 `sequence` 必须与计算后的先后顺序一致。

### 6.1 `ImpactScore`

`ImpactScore` 使用 `hpif-nine-dimension-smoothstep-v1` 九维千分制。完整维度定义、上限、公式与证据规则见[事件评分标准](./docs/事件评分标准.md)。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `algorithm` | `"hpif-nine-dimension-smoothstep-v1"` | 算法与契约标识 |
| `status` | `"rated"` 或 `"unrated"` | 是否具备完整九维评分依据 |
| `dimensions` | `object`，仅 `rated` | 九维原始分；每项只能为 0、10、20……100 |
| `rawScore` | `number`，仅 `rated` | 未取整的九维样条加权和 |
| `score` | `integer`，仅 `rated` | 正数四舍五入后的页面分，范围 0–1000 |
| `primaryRelation` | `string`，可选 | 主要因果关系类型 |
| `evidence` | `"adequate"` 或 `"strong"`，仅 `rated` 可选 | 评分证据状态 |

`dimensions` 必须且只能包含 `politicalChange`、`economicImpact`、`militaryScale`、`socialStructure`、`ideologicalCultural`、`internationalRelations`、`territorialSovereignty`、`institutionalLegacy`、`historicalTurningPoint`。资料不足必须使用 `status: "unrated"`，并省略 `dimensions`、`rawScore`、`score` 和 `evidence`，不得写成零分。

`primaryRelation` 只能是：

- `direct-causation`：直接因果；
- `structural-incubation`：结构孕育；
- `missed-opportunity`：错失机会，必须有明确史料论述，不能由编辑者自行反事实推演；
- `path-dependency`：路径依赖；
- `convergent-causation`：复合原因。

`evidence` 当前只允许 `adequate` 或 `strong`。证据不足的事件保留在资料库并标记 `unrated`，不得通过调低评分伪装成低影响事件。评分只帮助排序和发现因果链缺口，不得成为删掉“小事件”的理由。

事件卡片必须展示九维原始分和千分制总分，并同时展示 `primaryRelation` 和 `evidence`；`unrated` 必须显示“待评”，不得显示 0。评分不得称为历史价值、人物功过或道德评价。

## 7. 事件详情结构

`<dynasty-id>/details.json` 是以事件 ID 为键的对象。对象键、`detail.id` 和事件 `id` 必须完全一致。

### 7.1 当前有效字段

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 对应事件 ID |
| `chronology` | `ChronologyStep[]` | 普通事件的主要详情；按发生顺序写，每步必须增加新事实 |
| `evidence` | `Evidence[]` | 支撑事件正文的独立史料入口，当前要求 2–3 条 |
| `disputes` | `string[]` | 日期、数字、责任、动机或叙述差异；不得静默选边 |
| `originalQuote` | `string`，可选 | 可核对的短引文；必须能由 `evidence` 定位，不得伪造或过量摘录 |

`ChronologyStep`：

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `marker` | `string` | 年月、阶段或可定位时间点 |
| `title` | `string` | 该步骤发生的动作或变化 |
| `text` | `string` | 参与者、行动、对象、过程和可观察结果 |

`Evidence`：

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `title` | `string` | 史料作品、卷次/篇章和相关条目的可定位说明 |
| `url` | `string` | 指向正文、影印本或权威目录的稳定 `http(s)` 链接 |

### 7.2 schema v3 清理

`narrative`、`placeNote`、`background`、`factors`、`immediateAftermath` 和 `longTermImpact` 已在 schema v3 从事件详情删除。可读过程只存于 `chronology`，避免把首页摘要换句话重复到多个兼容字段。

## 8. 过程事件与子事件

`<dynasty-id>/processes.json` 是以父事件 ID 为键的对象。大型事件满足以下任意两项时，应建模为过程事件，而不是扩写一个长段落：

1. 跨越多个年份或明显阶段；
2. 存在多次关键决策、攻防、谈判或政权转换；
3. 多条战线或多个行动主体同时推进；
4. 前一阶段的结果直接改变下一阶段条件；
5. 不拆分就无法回答主要人物分别做了什么。

子事件正文的篇幅、事实密度、人物行动、史料与验收规则，以[子事件内容标准](./docs/子事件内容标准.md)为准。标准状态为 `selected`。当前 264 个子事件中仍有 188 个正文少于 180 字，并保留 715 个 `summary`、`consequence`、`transition` 废弃字段位置；人物双向行动投影已归零，但其余内容债务仍已进入精确内容基线，不得视为全量迁移完成。

### 8.1 `EventProcess`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `eventId` | `string` | 父事件 ID，与对象键一致 |
| `title` | `string` | 过程名称 |
| `span` | `string` | 完整起止时间 |
| `overview` | `string` | 只概括阶段范围，不复制所有子事件 |
| `granularity` | `"standard"` 或 `"deep"` | 深度标识；不能代替实际子事件数量与质量 |
| `subevents` | `SubEvent[]` | 非空；按 `sequence` 连续排序的子事件 |

### 8.2 `SubEvent`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 全站唯一且稳定 |
| `parentEventId` | `string` | 必须指向父事件 |
| `sequence` | `number` | 从 1 开始连续递增，不得重号或跳号 |
| `phase` | `string` | 所属阶段；同阶段可以包含多个连续子事件 |
| `date` | `string` | 尽可能精确的纪年或时间范围 |
| `title` | `string` | 具体发生的行动或状态变化 |
| `summary` | `string` | schema v1 兼容字段；不再扩写，不得与 `narrative` 重复 |
| `narrative` | `string` | 唯一人工编写的可读正文；依时间或行动顺序说明过程 |
| `places` | `string[]` | 本子事件实际涉及地点 |
| `actorActions` | `ActorAction[]` | 从已核对事实派生的人物行动投影，不得独立另写故事 |
| `consequence` | `string` | schema v1 兼容字段；直接结果改写入 `narrative`，本字段不再扩写 |
| `transition` | `string` | schema v1 兼容字段；阶段连接改写入 `narrative`，本字段不再扩写 |
| `certainty` | `"confirmed"`、`"probable"` 或 `"contested"` | 对该子事件叙述可靠度的显式标记 |
| `evidence` | `Evidence[]` | 直接支撑本子事件的史料 |
| `disputes` | `string[]` | 本子事件的具体争议 |

`ActorAction`：

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `personId` | `string` | 指向人物记录；新数据不得悬空 |
| `personName` | `string` | 当时使用的规范显示名 |
| `role` | `string` | 该时点身份，不使用事后获得的身份倒填 |
| `action` | `string` | 有来源支撑的具体行为 |
| `result` | `string` | 该行为的直接、可观察结果 |
| `target` | `string`，可选 | 行动对象；不明确时省略，不猜测 |

子事件与父事件适用相同的来源、清洗和禁评规则。`certainty: probable` 或 `contested` 时，正文必须使用与证据强度相符的表述，争议内容不得写成无条件事实。`summary`、`consequence`、`transition` 的正式删除属于破坏性契约变化，必须另行递增 `schemaVersion`、更新入口兼容逻辑并记录 ADR。

## 9. 人物数据结构

独立传记扩展见[人物传记数据结构](./docs/人物传记数据结构.md)、[收集与整理逻辑](./docs/人物传记收集与整理逻辑.md)及其[资料采集与展示方案](./docs/20260914-人物资料采集与展示方案.html)。三者已于 2026-09-14 依次由用户确认，状态均为 `selected`；已选方法版本仍为 `biography-evidence-v1`，正式站点尚未实现。关羽仅保留离线试采，不是运行迁移或发布；原独立长页布局不再采纳。确认顺序为“数据结构 → 收集与整理逻辑 → 实现与资料更新”；后续须补齐物理索引、迁移与校验实现，不得把已确认字段直接加进现行 schema 4 JSON，也不得把文档确认称为已完成资料更新。

`people.json` 与 `shared/people.json` 都是以人物 ID 为键的对象。对象键、`profile.id` 和 `detail.id` 必须一致。

### 9.1 根对象

| 字段 | 类型 | 权威性与用途 |
| --- | --- | --- |
| `profile` | `PersonProfile` | 人物规范名称、身份和短生平 |
| `detail` | `PersonDetail` | 人物专属生平阶段和来源说明 |
| `story` | `PersonStory[]` | 从事件摘要生成的投影，不得独立改写 |
| `processActions` | `PersonProcessAction[]` | 从子事件 `actorActions` 生成的投影 |
| `connections` | `PersonConnection[]` | 从事件共同出现关系生成的计数投影 |

### 9.2 `PersonProfile`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 全站唯一且稳定的 kebab-case ID |
| `name` | `string` | 规范显示名 |
| `otherNames` | `string[]`，可选 | 字、号、庙号、谥号或异名；不得创建重复人物 |
| `period` | `string` | 所属时代或政权范围 |
| `identity` | `string` | 中性身份概述，不写褒贬 |
| `bio` | `string` | 只写可核实的生平要点，不复制整件事件 |
| `arc` | `string` | 按时间概括人物行动轨迹，不能写文学化“人物弧光” |

### 9.3 `PersonDetail`

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 人物 ID |
| `lifespan` | `string` | 生卒年或有史料活动期；不详则明确写不详 |
| `origin` | `string` | 籍贯、出身或主要活动地域，必须区分 |
| `roles` | `string[]` | 可验证的身份、官职或历史角色 |
| `lifeStages` | `LifeStage[]` | 人物专属的分阶段生平 |
| `sourceNote` | `string` | 说明人物资料具体沿用或补充哪些史料；不得使用空泛编辑说明 |
| `legacy` | `string` | schema v1 兼容字段，页面不展示；不得新增评价性内容 |

`LifeStage` 使用 `years`、`title`、`text`。`text` 必须以人物为主体说明其行动、处境和直接结果；不得粘贴包含所有参与者的事件全文。

### 9.4 派生人物字段

`PersonStory` 是事件摘要的轻量投影：

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `id` | `string` | 对应事件 ID |
| `year` | `number` | 对应事件锚点年 |
| `temporal` | `EventTime` | 对应事件的可计算时间，必须与事件源一致 |
| `afterEventIds` | `string[]` | 对应事件的相对先后边，必须与事件源一致 |
| `date` / `title` / `summary` | `string` | 必须与事件源保持一致 |
| `people` / `places` / `topics` | `string[]` | 必须由事件源复制生成 |
| `sourceCount` | `number` | 必须与事件源一致 |
| `major` | `boolean`，可选 | 继承事件展示标记 |
| `kind` | `"process"`，可选 | 继承过程事件标记 |
| `processCount` | `number`，可选 | 继承子事件数量 |
| `regimeIds` | `string[]`，可选 | 继承兼容性元数据 |

`PersonProcessAction` 是子事件人物行动的反向索引：

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `processId` / `subEventId` | `string` | 指向父过程和子事件 |
| `processTitle` / `title` | `string` | 对应过程与子事件标题 |
| `date` | `string` | 对应子事件日期 |
| `role` | `string` | 该人物在子事件时点的身份 |
| `action` / `result` | `string` | 必须与对应 `ActorAction` 一致 |

`PersonConnection`：

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| `personId` | `string` | 共同出现在事件中的另一人物 |
| `count` | `number` | 共同事件数，只是计数，不表示关系性质 |

- 跨朝代人物优先放入 `shared/people.json`，不得在多个朝代文件维护互相漂移的副本。

## 10. 数据来源等级

当前 `evidence` 主要链接到中华经典古籍正文的公开访问页，其中多数访问路径位于维基文库，也包含少量官方文化机构、古籍数据库和镜像站。访问域名不是史料身份：同一部书的两个镜像仍然只算一个来源。

来源按以下等级使用：

| 等级 | 来源类型 | 使用规则 |
| --- | --- | --- |
| S1 | 同时代或近同时代文书、实录、档案、诏令、碑志、简牍、考古材料 | 优先用于日期、人物行动、制度与物证；说明保存与释读限制 |
| S2 | 正史、本纪、列传、编年史、纪事本末及后世系统汇编 | 可作为主要叙事来源；注意成书年代、政治立场和互相承袭 |
| S3 | 有作者、出版信息、页码或 DOI 的现代学术专著和同行评议论文；官方博物馆或研究机构资料 | 用于校勘、争议解释和考古/制度研究，不用通俗摘要替代原论证 |
| S4 | 百科、教材摘要、媒体文章、博客、论坛、搜索结果和无责任主体页面 | 仅用于发现线索，不能成为已发布事件的唯一或主要证据 |

AI 输出、模型总结和未公开的聊天内容不属于任何来源等级，不能写入 `evidence`。AI 可以帮助提取、对齐和检查，但每个进入 JSON 的事实仍须由人可访问的来源支撑。

### 10.1 最低来源要求

1. 每个已发布事件至少两部相互独立的史料作品，且至少一部达到 S1 或 S2；当前数据的 `sourceCount` 为 2–3。
2. 两个网站转载同一文本、同一底本或同一论文，不构成互证。
3. 大型过程的每个子事件都必须有自己的 `evidence`；父事件证据不能自动覆盖所有细节。
4. 人物行动必须能在对应子事件或人物专属史料中定位，不能从结果反推其动机。
5. 数字、日期、伤亡、兵力、人口和引语存在冲突时，保留不同记载并写入 `disputes`，不得平均、拼接或选最大值制造确定数字。
6. 对夏商周早期、传说与考古解释必须区分传世文献、出土材料和现代推断，不能混写为单一确定叙事。

### 10.2 引用定位

schema v1 的 `Evidence` 只有 `title` 和 `url`，因此 `title` 必须尽量写明作品、卷次、篇章、本纪/列传或纪年条目。链接应直达正文、影印本或权威目录，去除追踪参数；搜索结果页和短链不得作为正式链接。

当前 schema 缺少 `sourceType`、`author`、`edition`、`locator`、`accessedAt` 等结构化字段。需要新增这些字段时必须先设计新 schema、递增 `schemaVersion` 并完成全量迁移，不能只给部分朝代临时加字段。

## 11. 事件筛选与颗粒度标准

候选内容只有同时满足以下条件，才建模为事件：

- 有可定位时间或时间范围；
- 有明确行动主体、对象或承受者；
- 有地点或制度场景；
- 发生了可观察的行动、决策或状态变化；
- 能由至少两部独立史料支撑；
- 能连接当前时期的前因、过程或后果，而非孤立趣闻。

选择事件时不得只收录帝王更替与大战。应检查政治、军事、外交、制度、财政经济、社会、族群迁徙、文化、技术与生态等维度，但不得为了配额制造没有史料支撑的条目。

发现“A → ? → B”的因果断裂时，先记录为待研究候选；找不到中间史料就保留断裂，不得补写。长期制度、人口或经济结构若没有可定位事件，应作为结构性背景研究，不应伪装成某一年的事件。

### 11.1 拆分规则

- 同一时间、同一主要行动链且结果单一：使用普通事件与 2 个以上有效 `chronology` 步骤。
- 跨年、多阶段、多战线或多轮决策：使用过程事件和子事件。
- 一个子事件只描述一个可定位阶段；若内部仍有决定性转折，应继续拆分。
- 相邻阶段只通过 `narrative` 中可核实的行动或状态连接，不再扩写 `transition`；结尾不得添加“本条只讨论……”“不把……并入”等编辑说明。
- 政权建立、战争、改革、迁都、政变等大标签不能替代组成过程；例如四年战争不能只用一句概述。

## 12. 筛选、清洗与入库流程

每次新增或重写事件按以下顺序执行，不能先写完整叙事再补来源：

1. **候选登记**：确定事件边界、所属朝代/时期、与现有事件的关系和是否重复。
2. **来源收集**：先找 S1/S2，再用 S3 校勘；记录作品和精确位置，S4 只作线索。
3. **事实拆解**：逐条提取时间、人物、身份、地点、行动、对象、结果和原始措辞，不做文学化连接。
4. **交叉对齐**：比较不同史料的日期、人物、路线、数字和因果说法；一致项与争议项分开。
5. **决定颗粒度**：普通事件写 `chronology`；大型事件建 `process` 和 `subevents`，再从核对后的子事件事实派生 `actorActions`。
6. **规范化**：统一 ID、人物名、别名、纪年、地名、主题词、URL 和 JSON 格式。
7. **写入权威数据**：先事件/详情/过程，后生成人物 `story`、`processActions` 和 `connections`。
8. **结构验证**：检查类型、引用、计数、时期覆盖、顺序、重复和派生投影。
9. **史料复核**：由未参与初稿的人按来源逐条核对；无法复核的内容降级、移除或标争议。
10. **版本与交付**：更新清单计数和版本；验证、提交、推送、发布分别留证，不互相替代。

## 13. 文本清洗标准

### 13.1 必须清除的内容

任何事实字段不得出现以下类型的编辑话语：

- 范围声明：“本条聚焦……”“不把……并入”“这里只讨论……”；
- 空泛结论：“这说明……”“由此可见……”“具有重要意义……”；
- 事后评价：“成功完成统一”“英明决策”“腐朽无能”“必然导致……”；
- 无来源动机：“显然想要……”“意图必定是……”；
- 重复尾句：把前文再压缩成一句评论或总结；
- 数据编辑说明、地点编辑说明、评分说明和模型生成说明。

因果关系可以写，但必须是史料明确记载、多个事实可以直接支持，或以 `primaryRelation`、`certainty` 和 `disputes` 明确限定的分析；不能把时间先后自动写成因果。

### 13.2 规范化规则

- 文件使用 UTF-8、LF、两个空格缩进和合法 JSON，不允许注释、尾逗号或 BOM。
- 字符串去除首尾空白、重复空格和无意义换行；中文正文使用一致的全角标点。
- JSON 内容只能是纯文本；不得写 `<br>`、`<a>` 或其他 HTML。
- 必填字符串不得为空；可选字段无内容时优先省略，数组无内容使用 `[]`。
- 人名采用规范名，异名集中到 `otherNames`；不得因庙号、谥号、字号不同创建多人。
- 官职和身份按事件发生时点填写，不得用后来的最高官职倒填。
- 地名优先保留当时名称；现代地点只作明确说明，不冒充历史原称。
- `year` 只承担排序锚点，精确纪年、跨年范围和不确定性全部保留在 `date` 或 `span`。
- 原文引语必须逐字核对并保持短小；现代受版权保护材料只做转述和精确引用，不大量复制。
- URL 去除跟踪参数并优先选择稳定正文；链接失效时替换访问路径，不能因此删除史料身份和定位信息。

### 13.3 去重规则

- 事件身份固定按“时间范围 + 主要主体 + 核心行动 + 行动对象 + 直接结果”判断；标题、朝代视角和相似度分数不能单独判重。
- 时间兼容、核心行动相同、对象相同、直接结果相同，且人物、地点或史料至少一项重合时，才能定为 `same-occurrence` 并合并。
- 同一大型事件的不同阶段若行动或直接结果不同，登记为 `same-process-stage`，分别保留为子事件或相邻事件，不得误删。
- 相似度只召回候选；最终裁决必须写入 `scripts/event-identity-decisions.json`，合并时同步删除重复详情/过程并重定向人物故事与先后引用。
- 保留关系不是永久豁免：缺少当前策略、复审 epoch、五要素证据声明或任一端点指纹变化，均进入审计 stale backlog。
- 同一人物的异名：合并人物记录并补 `otherNames`。
- 同一史料的不同镜像：保留最稳定访问链接，只计一个来源。

## 14. 修改规则

1. 只编辑任务涉及的朝代和关联人物，不顺手全库改写。
2. 修改一个事件时，检查并同步该事件的 `events`、`details`、`processes` 和人物派生投影。
3. 触及旧记录时，应把该记录提升到本文件标准；不要求借一个小修复重写无关朝代。
4. 不得用格式化工具改写全部 JSON 顺序，除非任务明确授权全量迁移。
5. 不得手工猜测 `manifest` 计数；计数必须从文件实算。
6. 新增字段、改变字段语义、删除兼容字段或调整加载边界时，必须更新 `schemaVersion`、入口代码和 ADR。
7. 内容增补、交互能力或分片范围明显变化时更新 `0.MINOR.0`；不改变契约的错字、链接和小范围史实修正更新 `0.MINOR.PATCH`。未经明确决定不进入 `1.0.0`。
8. 不得把“已写入”“JSON 可解析”“浏览器可显示”“已发布”混为同一状态。

## 15. 验收门禁

任何数据或入口修改至少验证以下内容：

### 15.1 结构与关联

- 全部 JSON 通过 `jq empty`；
- 事件 ID 全站唯一；
- 每个事件恰有一个同 ID 详情，无孤立详情；
- `sourceCount` 等于 `evidence` 按史料作品去重后的数量，同一作品的卷次或镜像不重复计数；
- 过程对象键、`eventId`、父事件 ID 一致；
- `processCount === subevents.length`；
- 子事件 `sequence` 从 1 连续递增，`parentEventId` 正确；
- 新增 `actorActions.personId` 能解析到人物记录；
- 人物对象键、`profile.id`、`detail.id` 一致；
- 每个事件锚点年落入所属分片的一个时期，且时期关系与正式朝代区间一致；
- 清单的事件、详情、过程、人物、子事件和共享人物计数全部实算一致；
- 派生人物故事、过程行动和连接与事件源一致。

### 15.2 内容与来源

- 每个新增或改写事件至少两部独立来源；
- 每个新增子事件有独立证据和具体人物行动；关键子事件或争议事实有独立史料互证；
- 标准子事件为 220–420 字、2–3 段，关键子事件为 420–650 字、3–4 段；少于 180 字不通过，超过 700 字应复核拆分；
- 每个子事件有 4–10 个核心事实组，至少 3 个不是父摘要已有内容；
- `actorActions` 能逐条回指子事件事实与证据，不形成第二套叙事；
- 引文、日期、数字和人物身份能定位；
- 争议没有被静默消除；
- 摘要与详情不重复；每个时间步骤都提供新信息；
- 无评价性尾句、范围说明、模型说明或编辑备注；
- 评分有来源与因果链依据，不按名气批量填同一分数。

### 15.3 页面行为

- 通过本地 HTTP 打开首页；
- 朝代、时期、年份和视图状态刷新后保留；
- 普通事件与过程事件均能按需展开；
- 史料链接、人物页、搜索、夜览和移动端导航可用；
- 浏览器控制台没有新增错误；
- 动态加载仍只请求当前需要的朝代分片。

自动验证通过后仍需说明哪些内容完成了人工史料复核。没有人工复核证据时，只能报告结构或页面“已验证”，不能声称历史数据“准确无误”。

## 16. 禁止事项

- 禁止把 AI、百科摘要或搜索片段直接写成史实。
- 禁止为补齐因果链而虚构中间事件、动机、对话、数字或人物行动。
- 禁止把不同史料的数字相加、平均或拼接成新数字。
- 禁止删除争议以获得“整齐一致”的叙述。
- 禁止在正文尾部添加总结、评价、范围说明或“编辑认为”。
- 禁止把首页摘要原样复制到详情、子事件或人物生平。
- 禁止把 `connections.count` 解释为关系强度。
- 禁止在一个朝代文件中复制另一个朝代的整套人物或事件。
- 禁止为直接打开页面而在 HTML、JavaScript 或其他文件中复制历史 JSON；本地访问统一使用 `npm start`。
- 禁止未经单独授权执行暂存、提交、推送、创建 PR、合并或发布。
