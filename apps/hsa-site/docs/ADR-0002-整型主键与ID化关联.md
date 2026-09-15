# ADR-0002：数据主体采用整型主键，关联一律走 ID

状态：implemented

## 背景

整理前，全库关联几乎全部依赖字符串，产生四类问题：

1. **事件到人物靠姓名**：`Event.people` 是姓名字符串数组（4558 次引用），重名即串号；其中 313 个姓名在人物库中根本没有对应人物卡，引用悬空。
2. **人物故事是事件副本**：`Person.story[]` 内嵌完整事件对象（3603 条），数据与 `events.json` 双份存放，任何一端修改都会产生副本漂移；且存在 15 条跨分片引用。
3. **人物存在两套 ID 体系**：`pinyin-slug`（如 `xiang-yu`）1935 条与 `completion-hash`（如 `completion-han-0219-guan-yu-bei-fa-4790a209`）366 条并存。`SubEvent.actorActions[].personId` 用的是前者，人物库主键混用两者，`data/biographies/` 又用第三种（`completion-hash`）定位，三套标识互不相通。
4. **事件 ID 形态不统一**：既有 `han--206-founding`，也有含中文的 `jin-1206-南宋开禧北伐`，不利于排序、存储与跨系统交换。

字符串还承担了本不该由它承担的语义：时期归属靠年份区间命中，朝代归属靠目录位置推断，都不是显式绑定。

## 决定

**一、每个数据主体新增整型主键**，字段名统一为 `<entity>Id`，类型 `integer`：

| 主体 | 主键字段 | 号段 | 位置 |
|---|---|---|---|
| Dynasty | `dynastyId` | 1000001+ | `manifest.dynasties[]` |
| Period | `periodId` | 2000001+（全库连续） | `Dynasty.periods[]` |
| Event | `eventId` | 3000001+ | `events.json[]` |
| SubEvent | `subEventId` | 4000001+ | `processes.json[].subevents[]` |
| EventDetail | `detailId` | 5000001+ | `details.json[]` |
| EventProcess | `processId` | 6000001+ | `processes.json[]` |
| Person | `personId` | 7000001+ | `PersonRecord.profile` |
| Biography | `biographyId` | 8000001+ | `biographies/<id>/biography.json` |
| LifeEntry | `lifeEntryId` | 8100001+ | `life-entries.json[]` |
| Claim | `claimId` | 8200001+ | `claims.json[]` |
| Citation | `citationId` | 8300001+ | `citations.json[]` |
| Source | `sourceId` | 8400001+ | `sources.json[]` |

号段百万位即类型标识，孤立 ID 可自解释，校验器按区间断言，杜绝跨类型误绑。

**二、关联字段一律改为整型**，字段名保留、值类型替换：

- `Event.afterEventIds` → 整型数组（原为事件字符串 ID）
- `Event.dynastyId` / `Event.periodId` → 新增，显式绑定朝代与时期（原为隐式推断）
- `Event.peopleIds` → 新增，整型数组；`people` 姓名数组保留，仅供展示，由校验器强制两者一致
- `EventProcess.eventId` → 整型（原为父事件字符串 ID）
- `SubEvent.parentEventId`、`SubEvent.afterEventIds` → 整型
- `SubEvent.actorActions[].personId` → 整型（原为 pinyin slug）
- `EventDetail.eventId` → 新增整型外键（原仅靠对象键与事件同名的隐式绑定）
- `PersonRecord.dynastyId` → 新增；`PersonRecord.storyEventIds` → 新增整型数组，指向真实事件

**三、保留 legacy 字符串主键**。`Event.id`、`Person.profile.id`、`details.json` 与 `processes.json` 的对象键全部不动。它们已承担 URL 参数、对象定位与既有脚本的外部契约；整型主键取代的是"关联"，不是"标识"。

**四、分配规则确定性**：按 `manifest.dynasties[]` 顺序遍历朝代，文件内按现有数组顺序，同类型从 1 连续递增。同一份输入必然产出同一套 ID，迁移可重复、可比对。

**五、映射表与悬空清单落盘**：`data/identity-map.json` 记录全部 slug→整型 ID 映射与生成元信息，用于审计和回退；`data/identity-unresolved.json` 记录 313 个无法映射到人物卡的姓名及其出现位置，作为补建人物卡的输入。

**五之二、派生数据内的引用同样整型化**。`Person.story[]` 事件副本的 `afterEventIds`、`PersonRecord.processActions[].processId/subEventId`、`LifeEntry.paragraphs[].claimIds` 都在各自层级承担关联，只改上层会留下半字符串半整型的中间态，一并迁移。

**五之三（修订）、传记主体不保留冗余主键字段**。传记各主体（LifeEntry / Claim / Citation / Source）的 `id` 字段直接写整型主键，**不保留** `lifeEntryId`/`claimId`/`citationId`/`sourceId` 这类与 `id` 同值的冗余字段。迁移脚本的传记部分做追加式分配：已有整型 `id` 保留、只给新对象发号，新增人物不会重排已有主键；产出阶段可用手写 slug 占位，迁移时替换为整型并同步改写引用。外键字段（`evidence[].citationId`、`citation.sourceId`、`paragraphs[].claimIds`、`afterEntryIds`、`alternativeClaimIds`）保留字段名，值指向对方 `id`。

**五之三、迁移脚本必须幂等**。整型主键写入后若再次执行，不得把整型值当作 slug 二次查找（会把原 slug 覆盖成整型并丢失引用边）。所有改写前先判断目标值是否已是整型，是则原样保留。首次实现因缺少该判断导致数据污染，已从版本库还原后重跑。

**五之四、契约版本升至 5**。关联字段类型变更属不兼容变更，按 schema 自身定义递增 `schemaVersion`（4 → 5），同步 `manifest.json`、页面运行时版本门禁、契约回归与朝代归属断言。站点数据版本随之由 `0.68.0` 升为 `0.69.0` 以失效旧缓存，并连带重新绑定两处与数据版本绑定的登记：事件身份复审 epoch 的 `reviewedAtVersion`（事件五要素与 `distinctRelations` 集合未变，只重绑版本，不重开裁决）与内容债务基线的 `baselineFor.version`。

**六、不自动合并重名**。全库 213 个姓名对应多个 ID（含两个伯颜这类同名不同人的风险）。本轮按"一条记录一个 ID"1:1 注册，重名合并须逐条裁决并留重定向，沿用《人物传记收集与整理逻辑》的要求。另有 3 例同 slug 跨分片重复（诸葛瑾、张辽、张郃，汉与三国各存一份）：各记录仍持有唯一主键，引用统一指向首个登记的主 ID，重复项登记进 `duplicatePersons` 待裁决。

**七、新增门禁**：`scripts/validate-identity.mjs` 校验主键唯一性、号段正确、外键全部可解析、`afterEventIds` 无自环、`peopleIds` 与 `people` 一致，纳入 `npm run validate:data`。

## 后果

整型主键一旦分配即不可复用、不可重排；删除主体的 ID 永久留空，不得回填给新主体，否则历史链接与外部引用会指向错误对象。

`people` 姓名数组与 `peopleIds` 并存期间存在不一致可能，由校验器兜底；姓名不是关联依据，改姓名不影响绑定。

313 个悬空姓名意味着部分事件-人物关联暂时缺边，页面应容忍缺失：按 ID 解析不到人物时跳过，不得回退到按姓名匹配。

新增号段须在 ADR 中登记，避免与既有号段冲突。

## 修订（2026-09-15）：id 字段彻底整型化

用户进一步明确：**所有 `id` 字段的值必须是整型数字，没有例外**。据此：

- 所有主体的 `id` 字段直接写整型主键；与 `id` 同值的冗余 `xxId` 字段（主体自身的 `eventId`/`detailId`/`processId`/`subEventId`/`personId`/`dynastyId`/`periodId`）**全部删除**。
- 需要可读文本的一律移到独立的 `slug` 字段：`eventSlug`、`subEventSlug`、`personSlug`、`Dynasty.slug`、`Period.slug`。这些 slug 仅作外部标识、目录路径与回退，**不参与关联**。
- 归属与外键字段保留原名、值为整型：`Event.dynastyId/periodId`、`Detail.eventId`、`Process.eventId`、`SubEvent.parentEventId`、`afterEventIds`、`peopleIds`、`storyEventIds` 等。
- 对象容器（`details.json`/`processes.json`/`people.json`）的键改为 `String(整型 id)`；JS 访问 `obj[intKey]` 会自动转字符串键，无需改读取写法。
- 朝代/传记目录名保持 slug——目录名是文件路径，不是数据 id。
- 页面 URL 的 `dynasty`/`period`/`person`/`entry` 参数一律为整型；`view`/`subtab`/`schema`/`year` 属界面枚举或已是整型，保留。
