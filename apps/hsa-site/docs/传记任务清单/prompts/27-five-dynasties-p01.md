你是历史人物传记批量调度器。

本轮只跑一个分片：**27-five-dynasties-p01**（五代十国 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/27-five-dynasties-p01.json`
- 主归属分片：`five-dynasties`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/27-five-dynasties-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 27-five-dynasties-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 27-five-dynasties-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 27-five-dynasties-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 27-five-dynasties-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 朱温 | 7001107 | five-dynasties + tang | `zhu-wen` |
| 2 | 李晔 | 7001108 | five-dynasties + tang | `li-ye` |
| 3 | 李柷 | 7001109 | five-dynasties + tang | `li-zhu` |
| 4 | 崔胤 | 7001201 | five-dynasties + tang | `corpus-5d14-80e4` |
| 5 | 裴枢 | 7001281 | five-dynasties + tang | `corpus-88f4-67a2` |
| 6 | 柳璨 | 7001288 | five-dynasties + tang | `corpus-67f3-74a8` |
| 7 | 李茂贞 | 7001324 | five-dynasties + tang | `tang-person-92b6` |
| 8 | 李从珂 | 7001337 | five-dynasties | `li-congke` |
| 9 | 耶律德光 | 7001338 | five-dynasties + liao | `yelu-deguang` |
| 10 | 石重贵 | 7001339 | five-dynasties + liao | `shi-chonggui` |
| 11 | 李昪 | 7001340 | five-dynasties | `li-bian` |
| 12 | 李璟 | 7001341 | five-dynasties | `li-jing-southern-tang` |
| 13 | 刘知远 | 7001342 | five-dynasties | `liu-zhiyuan` |
| 14 | 郭威 | 7001343 | five-dynasties + liao | `guo-wei` |
| 15 | 刘崇 | 7001344 | five-dynasties | `liu-chong` |
| 16 | 柴荣 | 7001345 | five-dynasties | `chai-rong` |
| 17 | 高季兴 | 7001346 | five-dynasties | `gao-jixing` |
| 18 | 高继冲 | 7001347 | five-dynasties | `gao-jichong` |
| 19 | 李煜 | 7001348 | five-dynasties | `li-yu` |
| 20 | 刘鋹 | 7001349 | five-dynasties | `liu-chang` |
| 21 | 钱俶 | 7001350 | five-dynasties | `qian-chu` |
| 22 | 刘继元 | 7001351 | five-dynasties + song | `liu-jiyuan` |
| 23 | 赵匡胤 | 7001352 | five-dynasties + song | `zhao-kuangyin` |
| 24 | 赵光义 | 7001353 | five-dynasties + liao + song | `zhao-guangyi` |
| 25 | 王建 | 7001354 | five-dynasties | `corpus-738b-5efa` |
| 26 | 徐温 | 7001356 | five-dynasties | `corpus-5f90-6e29` |
| 27 | 张颢 | 7001357 | five-dynasties | `corpus-5f20-98a2` |
| 28 | 杨渥 | 7001358 | five-dynasties | `corpus-6768-6e25` |
| 29 | 杨隆演 | 7001359 | five-dynasties | `corpus-6768-9686-6f14` |
| 30 | 王延政 | 7001360 | five-dynasties | `corpus-738b-5ef6-653f` |
| 31 | 王延羲 | 7001361 | five-dynasties | `corpus-738b-5ef6-7fb2` |
| 32 | 耶律倍 | 7001362 | five-dynasties + liao | `corpus-8036-5f8b-500d` |
| 33 | 王镕 | 7001363 | five-dynasties | `corpus-738b-9555` |
| 34 | 张文礼 | 7001364 | five-dynasties | `corpus-5f20-6587-793c` |
| 35 | 王昭诲 | 7001365 | five-dynasties | `corpus-738b-662d-8bf2` |
| 36 | 李从曮 | 7001367 | five-dynasties | `corpus-674e-4ece-66ee` |
| 37 | 仁裕 | 7001368 | five-dynasties | `corpus-4ec1-88d5` |
| 38 | 后周州县官 | 7001370 | five-dynasties | `corpus-540e-5468-5dde-53bf-5b98` |
| 39 | 韩通 | 7001371 | five-dynasties | `corpus-97e9-901a` |
| 40 | 安重诲 | 7001379 | five-dynasties | `five-dynasties-person-1a7c` |
| 41 | 刘仁赡 | 7001381 | five-dynasties | `five-dynasties-person-f16c` |
| 42 | 范质 | 7001383 | five-dynasties | `five-dynasties-person-ccc9` |
| 43 | 王朴 | 7001384 | five-dynasties | `five-dynasties-person-3bc9` |
| 44 | 向训 | 7001385 | five-dynasties | `five-dynasties-person-4e91` |
| 45 | 周德威 | 7001397 | five-dynasties | `five-dynasties-person-e1c2` |
| 46 | 王景仁 | 7001398 | five-dynasties | `five-dynasties-person-027c` |
| 47 | 王彦章 | 7001399 | five-dynasties | `five-dynasties-person-ad9b` |
| 48 | 郭崇韬 | 7001401 | five-dynasties | `five-dynasties-person-9010` |
| 49 | 向延嗣 | 7001402 | five-dynasties | `five-dynasties-person-278f` |
| 50 | 康延孝 | 7001403 | five-dynasties | `five-dynasties-person-c2cb` |
| 51 | 董璋 | 7001405 | five-dynasties | `five-dynasties-person-90ba` |
| 52 | 赵在礼 | 7001406 | five-dynasties | `five-dynasties-person-c54a` |
| 53 | 元行钦 | 7001407 | five-dynasties | `five-dynasties-person-e638` |
| 54 | 李从厚 | 7001409 | five-dynasties | `five-dynasties-person-16b6` |
| 55 | 杨光远 | 7001410 | five-dynasties | `five-dynasties-person-b0db` |
| 56 | 安重荣 | 7001413 | five-dynasties | `five-dynasties-person-9f86` |
| 57 | 杜重威 | 7001415 | five-dynasties | `five-dynasties-person-9634` |
| 58 | 李金全 | 7001416 | five-dynasties | `five-dynasties-person-7568` |
| 59 | 马全节 | 7001418 | five-dynasties | `five-dynasties-person-69e4` |
| 60 | 李守贞 | 7001419 | five-dynasties | `five-dynasties-person-8eda` |

## 五、本片特别提醒

- 朝代区间：五代十国 902—979。
- **本片有 14 位跨朝代人物**（「绑定朝代」列含加号）：朱温、李晔、李柷、崔胤、裴枢、柳璨、李茂贞、耶律德光 等。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/60
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
