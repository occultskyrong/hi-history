你是历史人物传记批量调度器。

本轮只跑一个分片：**37-ming-p03**（明与南明 · 第 3 片 · 共 59 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/37-ming-p03.json`
- 主归属分片：`ming`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：59
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/37-ming-p03/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 37-ming-p03`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 37-ming-p03 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 37-ming-p03 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 37-ming-p03 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 丁广 | 7002062 | ming | `corpus-4e01-5e7f` |
| 2 | 朱玉 | 7002063 | ming | `corpus-6731-7389` |
| 3 | 唐尧臣 | 7002064 | ming | `corpus-5510-5c27-81e3` |
| 4 | 熊廷弼 | 7002065 | ming + qing | `corpus-718a-5ef7-5f3c` |
| 5 | 袁应泰 | 7002066 | ming + qing | `corpus-8881-5e94-6cf0` |
| 6 | 贺世贤 | 7002067 | ming | `corpus-8d3a-4e16-8d24` |
| 7 | 尤世功 | 7002068 | ming | `corpus-5c24-4e16-529f` |
| 8 | 张铨 | 7002069 | ming | `corpus-5f20-94e8` |
| 9 | 何廷魁 | 7002070 | ming | `corpus-4f55-5ef7-9b41` |
| 10 | 朱存枢 | 7002071 | ming | `corpus-6731-5b58-67a2` |
| 11 | 冯师孔 | 7002072 | ming | `corpus-51af-5e08-5b54` |
| 12 | 黄䌹 | 7002073 | ming | `corpus-9ec4-4339` |
| 13 | 牛金星 | 7002074 | ming | `corpus-725b-91d1-661f` |
| 14 | 唐时明 | 7002075 | ming | `corpus-5510-65f6-660e` |
| 15 | 史可法 | 7002076 | ming + qing | `corpus-53f2-53ef-6cd5` |
| 16 | 刘肇基 | 7002077 | ming | `corpus-5218-8087-57fa` |
| 17 | 图赖 | 7002078 | ming | `corpus-56fe-8d56` |
| 18 | 拜音图 | 7002079 | ming | `corpus-62dc-97f3-56fe` |
| 19 | 阿山 | 7002080 | ming | `corpus-963f-5c71` |
| 20 | 郑成功 | 7002081 | ming | `corpus-90d1-6210-529f` |
| 21 | 揆一 | 7002082 | ming | `corpus-63c6-4e00` |
| 22 | 何廷斌 | 7002083 | ming | `corpus-4f55-5ef7-658c` |
| 23 | 杨英 | 7002084 | ming | `corpus-6768-82f1` |
| 24 | 汤和 | 7002087 | ming | `ming-person-4df6` |
| 25 | 明升 | 7002088 | ming | `ming-person-dd61` |
| 26 | 阿鲁台 | 7002089 | ming | `ming-person-b25b` |
| 27 | 朱高炽 | 7002090 | ming | `ming-person-8105` |
| 28 | 王振 | 7002091 | ming | `ming-person-1a9a` |
| 29 | 王骥 | 7002092 | ming | `ming-person-8668` |
| 30 | 思任发 | 7002093 | ming | `ming-person-f5fa` |
| 31 | 邓茂七 | 7002094 | ming | `ming-person-9f7a` |
| 32 | 朱祁钰 | 7002095 | ming | `ming-person-96db` |
| 33 | 汪直 | 7002096 | ming | `ming-person-1f17` |
| 34 | 朱厚照 | 7002097 | ming | `ming-person-4726` |
| 35 | 刘瑾 | 7002098 | ming | `ming-person-7cfe` |
| 36 | 杨廷和 | 7002099 | ming | `ming-person-06b1` |
| 37 | 朱纨 | 7002100 | ming | `ming-person-b230` |
| 38 | 徐海 | 7002101 | ming | `ming-person-adf1` |
| 39 | 陈东 | 7002102 | ming | `ming-person-8359` |
| 40 | 胡宗宪 | 7002103 | ming | `ming-person-240b` |
| 41 | 朱翊钧 | 7002104 | ming | `ming-person-00b3` |
| 42 | 杨镐 | 7002105 | ming + qing | `ming-person-4e99` |
| 43 | 朱常洛 | 7002106 | ming | `ming-person-1897` |
| 44 | 朱由校 | 7002107 | ming | `ming-person-3fce` |
| 45 | 王化贞 | 7002108 | ming + qing | `ming-person-e598` |
| 46 | 杨涟 | 7002109 | ming | `ming-person-8218` |
| 47 | 左光斗 | 7002110 | ming | `ming-person-fa0c` |
| 48 | 陈奇瑜 | 7002111 | ming | `ming-person-261e` |
| 49 | 杨嗣昌 | 7002112 | ming | `ming-person-5e63` |
| 50 | 朱向洵 | 7002113 | ming | `ming-person-2ddb` |
| 51 | 洪承畴 | 7002114 | ming + qing | `ming-person-af7c` |
| 52 | 阎应元 | 7002115 | ming | `ming-person-5e0b` |
| 53 | 陈诚 | 7002116 | ming | `chen-cheng` |
| 54 | 朱高煦 | 7002117 | ming | `zhu-gaoxu` |
| 55 | 周忱 | 7002118 | ming | `zhou-chen` |
| 56 | 叶宗留 | 7002119 | ming | `ye-zongliu` |
| 57 | 思机发 | 7002120 | ming | `si-jifa` |
| 58 | 多铎 | 7002267 | ming + qing | `qing-person-9b18` |
| 59 | 永历帝 | 7002273 | ming + qing | `qing-person-c5b6` |

## 五、本片特别提醒

- 朝代区间：明与南明 1368—1662。
- **本片有 8 位跨朝代人物**（「绑定朝代」列含加号）：熊廷弼、袁应泰、史可法、杨镐、王化贞、洪承畴、多铎、永历帝。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/59
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
