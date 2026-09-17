# 人物传记整理 · 权威人物表与执行清单

> 由 `scripts/build-biography-task-lists.mjs` 生成，数据快照：2026-09-16T11:08:36.666Z

## 数据模型

**一人一个 `canonicalId`，朝代是多对多绑定。** 同一个人在秦朝和汉朝各有一条记录、各有一个 `personId`，
这是同一人的两条绑定关系，不是两个人。`canonical-people.json` 里每条包含：

| 字段 | 含义 |
|---|---|
| `canonicalId` | 权威整型主键，产出传记时填 `personId` |
| `canonicalName` | 还原后的历史人名（如「柴荣」，不是「周世宗柴荣」） |
| `nameVariants` | 库里出现过的所有写法 |
| `aliasIds` | 同一人在其他分片/写法下的旧 id，已并入 canonicalId |
| `dynasties` | 绑定的朝代分片，可能多个 |

源记录 2301 条 → 权威人物 1932 人：待办 1874 / 已完成 58 / 待确认 92。

## 用法

1. 在「执行分片」列点开某个分片的 **prompt** 链接 → 整份文本复制 → 粘贴到一个新对话里直接开跑。
2. 也可以直接说：`基于 apps/hsa-site/docs/人物传记整理-agent-prompt.md，开始抓取 <batch> 批次的数据。` 文档与 batch 合法时不再追问，直接领取批次并启动。
3. 一个对话只跑一个分片（≤60 人）；目标池容量为 5：公共 pool 对所有 batch 合计原子限额 5，平台可用槽位少于 5 时占满全部可用槽位并动态补位，完成一个立即补一个。429 后停止补位，inflight 继续收尾；冷却且 lease 排空后仅唯一 probe 可恢复。
4. 收尾仍按手册统一执行：迁移 → 登记 index.json → bump 版本 → 门禁。

## 清单总览

| 朝代 | 待办 | 执行分片（点 prompt 直接开跑） |
|---|---:|---|
| 夏 `xia` | 14 | [01-xia-p01](./prompts/01-xia-p01.md)（14） |
| 商 `shang` | 26 | [02-shang-p01](./prompts/02-shang-p01.md)（26） |
| 周 `zhou` | 188 | [03-zhou-p01](./prompts/03-zhou-p01.md)（60）<br>[04-zhou-p02](./prompts/04-zhou-p02.md)（60）<br>[05-zhou-p03](./prompts/05-zhou-p03.md)（60）<br>[06-zhou-p04](./prompts/06-zhou-p04.md)（8） |
| 秦 `qin` | 40 | [07-qin-p01](./prompts/07-qin-p01.md)（40） |
| 汉 `han` | 241 | [08-han-p01](./prompts/08-han-p01.md)（60）<br>[09-han-p02](./prompts/09-han-p02.md)（60）<br>[10-han-p03](./prompts/10-han-p03.md)（60）<br>[11-han-p04](./prompts/11-han-p04.md)（60）<br>[12-han-p05](./prompts/12-han-p05.md)（1） |
| 三国 `three-kingdoms` | 96 | [13-three-kingdoms-p01](./prompts/13-three-kingdoms-p01.md)（60）<br>[14-three-kingdoms-p02](./prompts/14-three-kingdoms-p02.md)（36） |
| 晋与十六国 `jin-sixteen-kingdoms` | 198 | [15-jin-sixteen-kingdoms-p01](./prompts/15-jin-sixteen-kingdoms-p01.md)（60）<br>[16-jin-sixteen-kingdoms-p02](./prompts/16-jin-sixteen-kingdoms-p02.md)（60）<br>[17-jin-sixteen-kingdoms-p03](./prompts/17-jin-sixteen-kingdoms-p03.md)（60）<br>[18-jin-sixteen-kingdoms-p04](./prompts/18-jin-sixteen-kingdoms-p04.md)（18） |
| 南北朝 `southern-northern-dynasties` | 103 | [19-southern-northern-dynasties-p01](./prompts/19-southern-northern-dynasties-p01.md)（60）<br>[20-southern-northern-dynasties-p02](./prompts/20-southern-northern-dynasties-p02.md)（43） |
| 隋 `sui` | 36 | [21-sui-p01](./prompts/21-sui-p01.md)（36） |
| 唐及同期东北、西南政权 `tang` | 266 | [22-tang-p01](./prompts/22-tang-p01.md)（60）<br>[23-tang-p02](./prompts/23-tang-p02.md)（60）<br>[24-tang-p03](./prompts/24-tang-p03.md)（60）<br>[25-tang-p04](./prompts/25-tang-p04.md)（60）<br>[26-tang-p05](./prompts/26-tang-p05.md)（26） |
| 五代十国 `five-dynasties` | 74 | [27-five-dynasties-p01](./prompts/27-five-dynasties-p01.md)（60）<br>[28-five-dynasties-p02](./prompts/28-five-dynasties-p02.md)（14） |
| 辽与西辽 `liao` | 50 | [29-liao-p01](./prompts/29-liao-p01.md)（50） |
| 宋与大理 `song` | 104 | [30-song-p01](./prompts/30-song-p01.md)（60）<br>[31-song-p02](./prompts/31-song-p02.md)（44） |
| 西夏 `western-xia` | 22 | [32-western-xia-p01](./prompts/32-western-xia-p01.md)（22） |
| 金 `jin` | 38 | [33-jin-p01](./prompts/33-jin-p01.md)（38） |
| 元与北元 `yuan` | 47 | [34-yuan-p01](./prompts/34-yuan-p01.md)（47） |
| 明与南明 `ming` | 179 | [35-ming-p01](./prompts/35-ming-p01.md)（60）<br>[36-ming-p02](./prompts/36-ming-p02.md)（60）<br>[37-ming-p03](./prompts/37-ming-p03.md)（59） |
| 后金与清 `qing` | 152 | [38-qing-p01](./prompts/38-qing-p01.md)（60）<br>[39-qing-p02](./prompts/39-qing-p02.md)（60）<br>[40-qing-p03](./prompts/40-qing-p03.md)（32） |
| **合计** | **1874** | 40 个分片 |

## 需要注意

- **待确认**（92 条，见 `review.json`）：名称仍未还原成历史人名，或同分片内存在同名记录但不能确定是否同一人。
- **已完成**（58 条，见 `done.json`）：必须同时已登记 index.json 且五个文件齐全；未登记或残缺目录不会被静默视为完成。
- 直接执行 prompt 会先原子 claim batch；每批 state 与暂存均隔离在 `apps/hsa-site/out/biography-batches/<batch>/`，共享正式写入须取得 global integration lock。
