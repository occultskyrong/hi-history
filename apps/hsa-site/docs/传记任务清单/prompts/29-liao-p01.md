你是历史人物传记批量调度器。

本轮只跑一个分片：**29-liao-p01**（辽与西辽 · 第 1 片 · 共 50 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/29-liao-p01.json`
- 主归属分片：`liao`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：50
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/29-liao-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 29-liao-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 29-liao-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 29-liao-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 29-liao-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 耶律阿保机 | 7001045 | liao + tang | `completion-liao-0916-founding-8036-5f8b-963f-4fdd-673a` |
| 2 | 萧太后 | 7001445 | liao | `completion-liao-1004-chanyuan-8427-592a-540e` |
| 3 | 寇准 | 7001451 | liao | `kou-zhun` |
| 4 | 杨业 | 7001452 | liao | `yang-ye` |
| 5 | 耶律淳 | 7001454 | liao | `corpus-8036-5f8b-6df3` |
| 6 | 耶律大石 | 7001455 | liao | `corpus-8036-5f8b-5927-77f3` |
| 7 | 萧普贤女 | 7001456 | liao | `corpus-8427-666e-8d24-5973` |
| 8 | 马赫木德 | 7001457 | liao | `corpus-9a6c-8d6b-6728-5fb7` |
| 9 | 桑贾尔 | 7001458 | liao | `corpus-6851-8d3e-5c14` |
| 10 | 屈出律 | 7001459 | liao | `corpus-5c48-51fa-5f8b` |
| 11 | 耶律直鲁古 | 7001460 | liao | `corpus-8036-5f8b-76f4-9c81-53e4` |
| 12 | 述律后 | 7001461 | liao | `corpus-8ff0-5f8b-540e` |
| 13 | 耶律阮 | 7001462 | liao | `corpus-8036-5f8b-962e` |
| 14 | 察割 | 7001463 | liao | `corpus-5bdf-5272` |
| 15 | 耶律璟 | 7001464 | liao | `corpus-8036-5f8b-749f` |
| 16 | 耶律隆绪 | 7001465 | liao | `corpus-8036-5f8b-9686-7eea` |
| 17 | 萧绰 | 7001466 | liao | `corpus-8427-7ef0` |
| 18 | 耶律贤 | 7001467 | liao | `corpus-8036-5f8b-8d24` |
| 19 | 耶律休哥 | 7001468 | liao + song | `corpus-8036-5f8b-4f11-54e5` |
| 20 | 萧道宁 | 7001469 | liao | `corpus-8427-9053-5b81` |
| 21 | 曹彬 | 7001471 | liao + song | `corpus-66f9-5f6c` |
| 22 | 耶律洪基 | 7001473 | liao + western-xia | `corpus-8fbd-9053-5b97-8036-5f8b-6d2a-57fa` |
| 23 | 耶律乙辛 | 7001474 | liao | `corpus-8036-5f8b-4e59-8f9b` |
| 24 | 耶律濬 | 7001475 | liao | `corpus-7687-592a-5b50-8036-5f8b-6fec` |
| 25 | 张孝杰 | 7001476 | liao | `corpus-5f20-5b5d-6770` |
| 26 | 耶律察割 | 7001478 | liao | `corpus-8036-5f8b-5bdf-5272` |
| 27 | 赵恒 | 7001483 | liao + song | `corpus-5b8b-771f-5b97-8d75-6052` |
| 28 | 曹利用 | 7001484 | liao | `corpus-66f9-5229-7528` |
| 29 | 耶律宗真 | 7001485 | liao | `corpus-8fbd-5174-5b97-8036-5f8b-5b97-771f` |
| 30 | 赵祯 | 7001486 | liao + song + western-xia | `corpus-5b8b-4ec1-5b97-8d75-796f` |
| 31 | 富弼 | 7001487 | liao | `corpus-5bcc-5f3c` |
| 32 | 完颜撒改 | 7001489 | liao | `corpus-5b8c-989c-6492-6539` |
| 33 | 韩延徽 | 7001490 | liao | `liao-person-4b35` |
| 34 | 康默记 | 7001491 | liao | `liao-person-6951` |
| 35 | 耶律突吕不 | 7001492 | liao | `liao-person-ff3a` |
| 36 | 鲁不古 | 7001493 | liao | `liao-person-1839` |
| 37 | 耶律屋质 | 7001494 | liao | `liao-person-4d78` |
| 38 | 郭袭 | 7001495 | liao | `liao-person-912a` |
| 39 | 韩德让 | 7001496 | liao | `liao-person-4695` |
| 40 | 小哥 | 7001502 | liao | `liao-person-e9c8` |
| 41 | 花哥 | 7001503 | liao | `liao-person-082a` |
| 42 | 剌葛 | 7001507 | liao | `liao-person-720b` |
| 43 | 迭剌 | 7001508 | liao | `liao-person-3476` |
| 44 | 萧耨斤 | 7001532 | liao | `liao-person-183b` |
| 45 | 耶律重元 | 7001533 | liao | `liao-person-17c5` |
| 46 | 涅鲁古 | 7001538 | liao | `liao-person-dda2` |
| 47 | 耶律仁先 | 7001539 | liao | `liao-person-fa53` |
| 48 | 萧观音 | 7001541 | liao | `liao-person-ad0a` |
| 49 | 赵惟一 | 7001542 | liao | `liao-person-6c0f` |
| 50 | 李元昊 | 7001577 | liao + song | `li-yuanhao` |

## 五、本片特别提醒

- 朝代区间：辽与西辽 916—1218。
- **本片有 7 位跨朝代人物**（「绑定朝代」列含加号）：耶律阿保机、耶律休哥、曹彬、耶律洪基、赵恒、赵祯、李元昊。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/50
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
