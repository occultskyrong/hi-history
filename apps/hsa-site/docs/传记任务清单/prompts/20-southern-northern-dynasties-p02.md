你是历史人物传记批量调度器。

本轮只跑一个分片：**20-southern-northern-dynasties-p02**（南北朝 · 第 2 片 · 共 43 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/20-southern-northern-dynasties-p02.json`
- 主归属分片：`southern-northern-dynasties`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：43
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/20-southern-northern-dynasties-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 20-southern-northern-dynasties-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 20-southern-northern-dynasties-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 20-southern-northern-dynasties-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 20-southern-northern-dynasties-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
   pool-acquire 决策：success 才出 queue 并 claim-person；pool-capacity 不新增、不标 failed，有 running 则 wait_agent 后再 fill、无 running 则报告容量占用并安全 release batch；pool-rate-limited/pool-draining/pool-half-open 停止补位，inflight 继续，running 清空后报告公共状态并 release batch；pool-busy 是短暂协调冲突，不出队不改状态，稍后有限重试；pool-duplicate/owner mismatch 是一致性问题，停止该人物或批次。
   - `{personId}` 填清单里的 `canonicalId`——这是该人物的权威整型主键，不要再取分片里的旧 id。
   - `{dynasty}` 填清单里的 `dynasties[0]`。若该人物 `dynasties` 有**多个**值，说明他跨朝代活动，
     sub agent 需**逐个读取**每个分片的 events.json / details.json 取相关事件，不要只读第一个。
4. 调用 `wait_agent` 等待 running map 中任一 sub agent 完成（可一次收到多个），绝不等待全部。对每个完成结果依次串行检查五文件与单目录自查，随后确保释放：先确认该 agent 报告的 finally release-person 与 pool-release 结果；若均成功则不重复调用。仅在 agent 未释放/异常退出且调度器仍持有已知 token 时补偿：person 用 release-person，pool 用 pool-release（429 为 rate-limited，其他为 failed/cancelled）。`person-not-claimed` 只有在确认该 agent 已释放后才可视为已完成；否则不得掩盖未知锁，保留诊断并停止该人物。锁确认释放后，才串行写人物状态 `staged`/`failed`（含 attempt/error）、从 running map 删除；每处理一个就立即回到 fill。429 后停止补位：inflight 继续释放；冷却且 lease 排空后控制器只给一个唯一 probe。取消或未实际执行不算恢复：reserved 只可 cancelled，probe cancelled 保持 open；仅 running probe 的 success/failed 恢复，rate-limited 重开退避。完成一个立即补一个，绝不按波次等待，不得让同一 slug 同时运行。
5. 仅当 queue 为空且 running map 为空，才 claim-integration 并正式入库：锁内串行 promote（保留 staging、拒绝覆盖）→ migration → index.json → 版本 → `npm --prefix apps/hsa-site test`。成功后逐人 integrated；未全部 integrated 时 batch 不得标 integrated。
6. sub agent 无论成功失败都在 finally 执行 release-person 与 pool-release（outcome success/failed/cancelled/rate-limited），并报告两个命令输出；调度器对仍存在的 token 也只按上述确保释放逻辑处理。公共 pool open 后 running 清空时不忙轮询：报告 blockedUntil 并释放 batch 锁，下一会话或仍活跃会话到期后由唯一 probe 恢复。正式入库任一步失败：保留 staged/promoted 与 batch integration error，重试只继续入库；finally 释放本会话已知的 integration/batch token。未知/stale lock 或 lease 不自动删除，不得伪报 integrated。

## 四、本片人物清单

| # | 人物 | canonicalId | 绑定朝代 | slug |
|---:|---|---:|---|---|
| 1 | 拓跋弘 | 7000955 | southern-northern-dynasties | `corpus-62d3-8dcb-5f18` |
| 2 | 李安世 | 7000956 | southern-northern-dynasties | `corpus-674e-5b89-4e16` |
| 3 | 李冲 | 7000957 | southern-northern-dynasties | `corpus-674e-51b2` |
| 4 | 元诩 | 7000958 | southern-northern-dynasties | `corpus-5143-8be9` |
| 5 | 元雍 | 7000959 | southern-northern-dynasties | `corpus-9ad8-9633-738b-5143-96cd` |
| 6 | 宇文毓 | 7000960 | southern-northern-dynasties | `corpus-5b87-6587-6bd3` |
| 7 | 赵贵 | 7000961 | southern-northern-dynasties | `corpus-8d75-8d35` |
| 8 | 拓跋嗣 | 7000964 | southern-northern-dynasties | `completion-southern-northern-dynasties-422-2b5d849be775` |
| 9 | 刘义隆 | 7000965 | southern-northern-dynasties | `completion-southern-northern-dynasties-424-7ce6242add85` |
| 10 | 徐羡之 | 7000966 | southern-northern-dynasties | `completion-southern-northern-dynasties-424-4b20658d0052` |
| 11 | 傅亮 | 7000967 | southern-northern-dynasties | `completion-southern-northern-dynasties-424-07eea5026584` |
| 12 | 崔浩 | 7000969 | southern-northern-dynasties | `completion-southern-northern-dynasties-446-79c13febc081` |
| 13 | 寇谦之 | 7000970 | southern-northern-dynasties | `completion-southern-northern-dynasties-446-4caeafd3788a` |
| 14 | 刘诞 | 7000971 | southern-northern-dynasties | `completion-southern-northern-dynasties-455-f1a341ea0ee1` |
| 15 | 沈庆之 | 7000972 | southern-northern-dynasties | `completion-southern-northern-dynasties-455-d10940aa152c` |
| 16 | 刘昱 | 7000973 | southern-northern-dynasties | `completion-southern-northern-dynasties-470-ed8cfe36a1b7` |
| 17 | 刘准 | 7000974 | southern-northern-dynasties | `completion-southern-northern-dynasties-477-87b654e5c92b` |
| 18 | 元恂 | 7000975 | southern-northern-dynasties | `completion-southern-northern-dynasties-497-f99a76dccc6f` |
| 19 | 元恪 | 7000976 | southern-northern-dynasties | `completion-southern-northern-dynasties-499-48319ba26e85` |
| 20 | 高肇 | 7000977 | southern-northern-dynasties | `completion-southern-northern-dynasties-500-fda74792f642` |
| 21 | 萧宏 | 7000978 | southern-northern-dynasties | `completion-southern-northern-dynasties-505-a6a04bd27ad2` |
| 22 | 韦睿 | 7000979 | southern-northern-dynasties | `completion-southern-northern-dynasties-513-0602de14c874` |
| 23 | 元英 | 7000980 | southern-northern-dynasties | `completion-southern-northern-dynasties-513-ffe7993aff69` |
| 24 | 元怿 | 7000981 | southern-northern-dynasties | `completion-southern-northern-dynasties-516-8025719881b4` |
| 25 | 刘腾 | 7000982 | southern-northern-dynasties | `completion-southern-northern-dynasties-516-70405787ef10` |
| 26 | 张仲瑀 | 7000983 | southern-northern-dynasties | `completion-southern-northern-dynasties-518-8f60413f2edf` |
| 27 | 元叉 | 7000984 | southern-northern-dynasties | `completion-southern-northern-dynasties-520-c922873e57f5` |
| 28 | 杜洛周 | 7000986 | southern-northern-dynasties | `completion-southern-northern-dynasties-525-737114b47eee` |
| 29 | 鲜于修礼 | 7000987 | southern-northern-dynasties | `completion-southern-northern-dynasties-525-09a86fd78f2f` |
| 30 | 元子攸 | 7000988 | southern-northern-dynasties | `completion-southern-northern-dynasties-530-eb96e79cbdf5` |
| 31 | 元修 | 7000989 | southern-northern-dynasties | `completion-southern-northern-dynasties-532-a29d0da14e02` |
| 32 | 元宝炬 | 7000990 | southern-northern-dynasties | `completion-southern-northern-dynasties-535-c48226b40366` |
| 33 | 高敖曹 | 7000991 | southern-northern-dynasties | `completion-southern-northern-dynasties-538-83f893e259d5` |
| 34 | 高澄 | 7000992 | southern-northern-dynasties | `completion-southern-northern-dynasties-546-6c884d8fc4cf` |
| 35 | 陈蒨 | 7000993 | southern-northern-dynasties | `completion-southern-northern-dynasties-559-b83abeb65112` |
| 36 | 陆令萱 | 7000994 | southern-northern-dynasties | `completion-southern-northern-dynasties-574-92e0d1d6528a` |
| 37 | 和士开 | 7000995 | southern-northern-dynasties | `completion-southern-northern-dynasties-574-45a55b086e1e` |
| 38 | 宇文赟 | 7000996 | southern-northern-dynasties | `completion-southern-northern-dynasties-578-50b67c9f1c6f` |
| 39 | 刘昉 | 7000998 | southern-northern-dynasties | `completion-southern-northern-dynasties-579-b6faaef51819` |
| 40 | 郑译 | 7000999 | southern-northern-dynasties | `completion-southern-northern-dynasties-579-92f60566c6e8` |
| 41 | 陈顼 | 7001001 | southern-northern-dynasties | `completion-southern-northern-dynasties-582-32efb34dd7cb` |
| 42 | 宇文阐 | 7001008 | southern-northern-dynasties + sui | `yuwen-chan` |
| 43 | 陈叔宝 | 7001011 | southern-northern-dynasties + sui | `chen-shubao` |

## 五、本片特别提醒

- 朝代区间：南北朝 420—589。
- **本片有 2 位跨朝代人物**（「绑定朝代」列含加号）：宇文阐、陈叔宝。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/43
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
