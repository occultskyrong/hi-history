你是历史人物传记批量调度器。

本轮只跑一个分片：**04-zhou-p02**（周 · 第 2 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/04-zhou-p02.json`
- 主归属分片：`zhou`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/04-zhou-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 04-zhou-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 04-zhou-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 04-zhou-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 04-zhou-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 齐康公 | 7000103 | zhou | `corpus-9f50-5eb7-516c` |
| 2 | 周安王 | 7000104 | zhou | `corpus-5468-5b89-738b` |
| 3 | 周桓王 | 7000105 | zhou | `corpus-5468-6853-738b` |
| 4 | 郑庄公 | 7000106 | zhou | `corpus-90d1-5e84-516c` |
| 5 | 曼伯 | 7000107 | zhou | `corpus-66fc-4f2f` |
| 6 | 原繁 | 7000108 | zhou | `corpus-539f-7e41` |
| 7 | 祭仲足 | 7000109 | zhou | `corpus-796d-4ef2-8db3` |
| 8 | 高渠弥 | 7000110 | zhou | `corpus-9ad8-6e20-5f25` |
| 9 | 祝聃 | 7000111 | zhou | `corpus-795d-8043` |
| 10 | 屈完 | 7000112 | zhou | `corpus-5c48-5b8c` |
| 11 | 魏惠王 | 7000113 | zhou | `corpus-9b4f-60e0-738b` |
| 12 | 庞涓 | 7000114 | zhou | `corpus-5e9e-6d93` |
| 13 | 赵成侯 | 7000115 | zhou | `corpus-8d75-6210-4faf` |
| 14 | 齐威王 | 7000116 | zhou | `corpus-9f50-5a01-738b` |
| 15 | 田忌 | 7000117 | zhou | `corpus-7530-5fcc` |
| 16 | 孙膑 | 7000118 | zhou | `corpus-5b59-8191` |
| 17 | 赵武灵王 | 7000119 | zhou | `corpus-8d75-6b66-7075-738b` |
| 18 | 肥义 | 7000120 | zhou | `corpus-80a5-4e49` |
| 19 | 公子成 | 7000121 | zhou | `corpus-516c-5b50-6210` |
| 20 | 燕昭王 | 7000122 | zhou | `corpus-71d5-662d-738b` |
| 21 | 乐毅 | 7000123 | zhou | `corpus-4e50-6bc5` |
| 22 | 齐湣王 | 7000124 | zhou | `corpus-9f50-6e63-738b` |
| 23 | 魏安釐王 | 7000125 | zhou | `corpus-9b4f-5b89-91d0-738b` |
| 24 | 如姬 | 7000127 | zhou | `corpus-5982-59ec` |
| 25 | 晋鄙 | 7000128 | zhou | `corpus-664b-9119` |
| 26 | 朱亥 | 7000129 | zhou | `corpus-6731-4ea5` |
| 27 | 赵孝成王 | 7000130 | zhou | `corpus-8d75-5b5d-6210-738b` |
| 28 | 鲁昭公 | 7000131 | zhou | `corpus-9c81-662d-516c` |
| 29 | 季孙意如 | 7000132 | zhou | `corpus-5b63-5b59-610f-5982` |
| 30 | 孟孙氏 | 7000133 | zhou | `corpus-5b5f-5b59-6c0f` |
| 31 | 叔孙氏 | 7000134 | zhou | `corpus-53d4-5b59-6c0f` |
| 32 | 郈昭伯 | 7000135 | zhou | `corpus-90c8-662d-4f2f` |
| 33 | 赵袑 | 7000136 | zhou | `corpus-8d75-8891` |
| 34 | 许钧 | 7000137 | zhou | `corpus-8bb8-94a7` |
| 35 | 公子章 | 7000138 | zhou | `corpus-516c-5b50-7ae0` |
| 36 | 牛翦 | 7000139 | zhou | `corpus-725b-7fe6` |
| 37 | 赵希 | 7000140 | zhou | `corpus-8d75-5e0c` |
| 38 | 熊通 | 7000141 | zhou | `corpus-695a-6b66-738b-718a-901a` |
| 39 | 随侯 | 7000142 | zhou | `corpus-968f-4faf` |
| 40 | 鬭伯比 | 7000143 | zhou | `corpus-9b2d-4f2f-6bd4` |
| 41 | 太宰嚭 | 7000144 | zhou | `corpus-592a-5bb0-56ad` |
| 42 | 魏太子申 | 7000145 | zhou | `corpus-9b4f-592a-5b50-7533` |
| 43 | 秦惠王 | 7000146 | zhou | `corpus-79e6-60e0-738b` |
| 44 | 张仪 | 7000147 | zhou | `corpus-5f20-4eea` |
| 45 | 司马错 | 7000148 | zhou | `corpus-53f8-9a6c-9519` |
| 46 | 蜀王 | 7000149 | zhou | `corpus-8700-738b` |
| 47 | 秦昭王 | 7000150 | zhou | `corpus-79e6-662d-738b` |
| 48 | 魏冉 | 7000151 | zhou | `corpus-9b4f-5189` |
| 49 | 公孙喜 | 7000152 | zhou | `corpus-516c-5b59-559c` |
| 50 | 楚顷襄王 | 7000153 | zhou | `corpus-695a-9877-8944-738b` |
| 51 | 周穆王 | 7000154 | zhou | `corpus-5468-7a46-738b` |
| 52 | 犬戎首领 | 7000155 | zhou | `corpus-72ac-620e-9996-9886` |
| 53 | 西王母 | 7000156 | zhou | `corpus-897f-738b-6bcd` |
| 54 | 周共王 | 7000157 | zhou | `corpus-5468-5171-738b` |
| 55 | 密康公 | 7000158 | zhou | `corpus-5bc6-5eb7-516c` |
| 56 | 母氏 | 7000159 | zhou | `corpus-6bcd-6c0f` |
| 57 | 女戎 | 7000160 | zhou | `corpus-5973-620e` |
| 58 | 荣夷公 | 7000161 | zhou | `corpus-8363-5937-516c` |
| 59 | 芮良夫 | 7000162 | zhou | `corpus-82ae-826f-592b` |
| 60 | 卫巫 | 7000163 | zhou | `corpus-536b-5deb` |

## 五、本片特别提醒

- 朝代区间：周 前1046—前256。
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
