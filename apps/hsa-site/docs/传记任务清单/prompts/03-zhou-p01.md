你是历史人物传记批量调度器。

本轮只跑一个分片：**03-zhou-p01**（周 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/03-zhou-p01.json`
- 主归属分片：`zhou`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/03-zhou-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 03-zhou-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 03-zhou-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 03-zhou-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 03-zhou-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 周公旦 | 7000043 | zhou | `completion-zhou--1043-zhougong-regency-5468-516c-65e6` |
| 2 | 周昭王 | 7000044 | zhou | `completion-zhou--977-zhaowang-south-5468-662d-738b` |
| 3 | 姬胡 | 7000045 | zhou | `completion-zhou--841-gonghe-5468-5389-738b` |
| 4 | 姬宫湦 | 7000046 | zhou | `completion-zhou--771-western-fall-5468-5e7d-738b` |
| 5 | 姬宜臼 | 7000047 | zhou | `completion-zhou--771-western-fall-5468-5e73-738b` |
| 6 | 齐桓公 | 7000048 | zhou | `completion-zhou--681-beixing-9f50-6853-516c` |
| 7 | 管仲 | 7000049 | zhou | `completion-zhou--681-beixing-7ba1-4ef2` |
| 8 | 晋文公 | 7000050 | zhou | `completion-zhou--632-chengpu-664b-6587-516c` |
| 9 | 楚庄王 | 7000051 | zhou | `completion-zhou--597-bi-695a-5e84-738b` |
| 10 | 向戌 | 7000052 | zhou | `completion-zhou--546-truce-5411-620c` |
| 11 | 阖闾 | 7000053 | zhou | `completion-zhou--506-boju-5434-738b-9616-95fe` |
| 12 | 伍子胥 | 7000054 | zhou | `completion-zhou--506-boju-4f0d-5b50-80e5` |
| 13 | 赵襄子 | 7000055 | zhou | `completion-zhou--453-zhi-clan-8d75-8944-5b50` |
| 14 | 周威烈王 | 7000056 | zhou | `completion-zhou--403-three-jin-5468-5a01-70c8-738b` |
| 15 | 商鞅 | 7000057 | zhou | `completion-zhou--356-shangyang-5546-9785` |
| 16 | 秦孝公 | 7000058 | zhou | `completion-zhou--356-shangyang-79e6-5b5d-516c` |
| 17 | 白起 | 7000059 | zhou | `completion-zhou--260-changping-767d-8d77` |
| 18 | 赵括 | 7000060 | zhou | `completion-zhou--260-changping-8d75-62ec` |
| 19 | 秦昭襄王 | 7000061 | zhou | `completion-zhou--256-royal-end-79e6-662d-8944-738b` |
| 20 | 晋献公 | 7000062 | zhou | `corpus-664b-732e-516c` |
| 21 | 荀息 | 7000063 | zhou | `corpus-8340-606f` |
| 22 | 虞公 | 7000064 | zhou | `corpus-865e-516c` |
| 23 | 宫之奇 | 7000065 | zhou | `corpus-5bab-4e4b-5947` |
| 24 | 周襄王 | 7000066 | zhou | `corpus-5468-8944-738b` |
| 25 | 宰孔 | 7000067 | zhou | `corpus-5bb0-5b54` |
| 26 | 晋惠公 | 7000068 | zhou | `corpus-664b-60e0-516c` |
| 27 | 秦穆公 | 7000069 | zhou | `corpus-79e6-7a46-516c` |
| 28 | 韩简 | 7000070 | zhou | `corpus-97e9-7b80` |
| 29 | 穆姬 | 7000071 | zhou | `corpus-7a46-59ec` |
| 30 | 宋襄公 | 7000072 | zhou | `corpus-5b8b-8944-516c` |
| 31 | 子鱼 | 7000073 | zhou | `corpus-5b50-9c7c` |
| 32 | 楚成王 | 7000074 | zhou | `corpus-695a-6210-738b` |
| 33 | 王子带 | 7000075 | zhou | `corpus-738b-5b50-5e26` |
| 34 | 孟明视 | 7000076 | zhou | `corpus-5b5f-660e-89c6` |
| 35 | 晋襄公 | 7000077 | zhou | `corpus-664b-8944-516c` |
| 36 | 先轸 | 7000078 | zhou | `corpus-5148-8f78` |
| 37 | 弦高 | 7000079 | zhou | `corpus-5f26-9ad8` |
| 38 | 晋厉公 | 7000080 | zhou | `corpus-664b-5389-516c` |
| 39 | 楚共王 | 7000081 | zhou | `corpus-695a-5171-738b` |
| 40 | 郤至 | 7000082 | zhou | `corpus-90e4-81f3` |
| 41 | 栾书 | 7000083 | zhou | `corpus-683e-4e66` |
| 42 | 楚灵王 | 7000084 | zhou | `corpus-695a-7075-738b` |
| 43 | 陈哀公 | 7000085 | zhou | `corpus-9648-54c0-516c` |
| 44 | 公子招 | 7000086 | zhou | `corpus-516c-5b50-62db` |
| 45 | 公子弃疾 | 7000087 | zhou | `corpus-516c-5b50-5f03-75be` |
| 46 | 穿封戌 | 7000088 | zhou | `corpus-7a7f-5c01-620c` |
| 47 | 伍奢 | 7000089 | zhou | `corpus-4f0d-5962` |
| 48 | 楚平王 | 7000090 | zhou | `corpus-695a-5e73-738b` |
| 49 | 费无极 | 7000091 | zhou | `corpus-8d39-65e0-6781` |
| 50 | 吴王僚 | 7000092 | zhou | `corpus-5434-738b-50da` |
| 51 | 勾践 | 7000093 | zhou | `corpus-8d8a-738b-52fe-8df5` |
| 52 | 夫差 | 7000094 | zhou | `corpus-5434-738b-592b-5dee` |
| 53 | 范蠡 | 7000095 | zhou | `corpus-8303-8821` |
| 54 | 文种 | 7000096 | zhou | `corpus-6587-79cd` |
| 55 | 伯嚭 | 7000097 | zhou | `corpus-4f2f-56ad` |
| 56 | 田常 | 7000098 | zhou | `corpus-7530-5e38` |
| 57 | 齐简公 | 7000099 | zhou | `corpus-9f50-7b80-516c` |
| 58 | 监止 | 7000100 | zhou | `corpus-76d1-6b62` |
| 59 | 齐平公 | 7000101 | zhou | `corpus-9f50-5e73-516c` |
| 60 | 田和 | 7000102 | zhou | `corpus-7530-548c` |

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
