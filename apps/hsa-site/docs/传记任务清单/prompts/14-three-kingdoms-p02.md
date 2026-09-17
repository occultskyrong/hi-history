你是历史人物传记批量调度器。

本轮只跑一个分片：**14-three-kingdoms-p02**（三国 · 第 2 片 · 共 36 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/14-three-kingdoms-p02.json`
- 主归属分片：`three-kingdoms`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：36
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/14-three-kingdoms-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 14-three-kingdoms-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 14-three-kingdoms-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 14-three-kingdoms-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 14-three-kingdoms-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 卑衍 | 7000652 | three-kingdoms | `completion-three-kingdoms-0238-gongsun-yuan-fu-wang-42baa962` |
| 2 | 杨祚 | 7000653 | three-kingdoms | `completion-three-kingdoms-0238-gongsun-yuan-fu-wang-24456b5e` |
| 3 | 王观 | 7000654 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-c6996ea7` |
| 4 | 何晏 | 7000655 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-13bad6dd` |
| 5 | 邓飏 | 7000656 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-62b7d3b0` |
| 6 | 丁谧 | 7000657 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-ed39926b` |
| 7 | 毕轨 | 7000658 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-0abf7814` |
| 8 | 李胜 | 7000659 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-c6ecec56` |
| 9 | 桓范 | 7000660 | three-kingdoms | `completion-three-kingdoms-0249-gao-ping-ling-zhi-bian-86232d00` |
| 10 | 杨弘 | 7000661 | three-kingdoms | `completion-three-kingdoms-0251-wang-ling-zhi-luan-0addbb2e` |
| 11 | 黄华 | 7000662 | three-kingdoms | `completion-three-kingdoms-0251-wang-ling-zhi-luan-917d920e` |
| 12 | 文钦 | 7000663 | three-kingdoms | `completion-three-kingdoms-0255-dong-guan-zhi-luan-f7906026` |
| 13 | 王基 | 7000664 | three-kingdoms | `completion-three-kingdoms-0255-dong-guan-zhi-luan-6f144d39` |
| 14 | 王基督 ⚠ | 7000665 | three-kingdoms | `completion-three-kingdoms-0255-dong-guan-zhi-luan-42a9e686` |
| 15 | 文鸯 | 7000666 | three-kingdoms | `completion-three-kingdoms-0258-zhuge-dan-bai-wang-6f68a125` |
| 16 | 文虎 | 7000667 | three-kingdoms | `completion-three-kingdoms-0258-zhuge-dan-bai-wang-b7c42b8b` |
| 17 | 贾充 | 7000668 | three-kingdoms | `completion-three-kingdoms-0260-cao-mao-zhi-si-323e6b18` |
| 18 | 成济 | 7000669 | three-kingdoms | `completion-three-kingdoms-0260-cao-mao-zhi-si-30184024` |
| 19 | 王沈 | 7000670 | three-kingdoms | `completion-three-kingdoms-0260-cao-mao-zhi-si-d9ccfb12` |
| 20 | 王业 | 7000671 | three-kingdoms | `completion-three-kingdoms-0260-cao-mao-zhi-si-ce735c0a` |
| 21 | 曹奂 | 7000672 | three-kingdoms | `completion-three-kingdoms-0260-cao-mao-zhi-si-d6bee588` |
| 22 | 诸葛绪 | 7000673 | three-kingdoms | `completion-three-kingdoms-0263-shu-han-mie-wang-866e8aad` |
| 23 | 诸葛瞻 | 7000674 | three-kingdoms | `completion-three-kingdoms-0263-shu-han-mie-wang-f65fdf89` |
| 24 | 马邈 | 7000675 | three-kingdoms | `completion-three-kingdoms-0263-shu-han-mie-wang-2480a550` |
| 25 | 步阐 | 7000676 | three-kingdoms | `completion-three-kingdoms-0272-xi-ling-zhi-zhan-8e7526fe` |
| 26 | 杨肇 | 7000678 | three-kingdoms | `completion-three-kingdoms-0272-xi-ling-zhi-zhan-3639376f` |
| 27 | 孙遵 | 7000679 | three-kingdoms | `completion-three-kingdoms-0272-xi-ling-zhi-zhan-9a15e557` |
| 28 | 留虑 | 7000680 | three-kingdoms | `completion-three-kingdoms-0272-xi-ling-zhi-zhan-27d08fe7` |
| 29 | 徐胤 | 7000681 | three-kingdoms | `completion-three-kingdoms-0272-xi-ling-zhi-zhan-4b5a7346` |
| 30 | 王浑 | 7000683 | three-kingdoms | `completion-three-kingdoms-0279-jin-fa-wu-2eb1f019` |
| 31 | 胡奋 | 7000685 | three-kingdoms | `completion-three-kingdoms-0279-jin-fa-wu-fc8156c0` |
| 32 | 司马伷 | 7000686 | three-kingdoms | `completion-three-kingdoms-0279-jin-fa-wu-29d25dcb` |
| 33 | 唐彬 | 7000687 | three-kingdoms | `completion-three-kingdoms-0279-jin-fa-wu-0977c5bb` |
| 34 | 张象 | 7000688 | three-kingdoms | `completion-three-kingdoms-0280-wu-mie-wang-9cf4f8fe` |
| 35 | 陶濬 | 7000689 | three-kingdoms | `completion-three-kingdoms-0280-wu-mie-wang-de12827c` |
| 36 | 刘琮 | 7000690 | three-kingdoms | `three-kingdoms-person-7927` |

### 本片已知疑点（⚠ 标记项）

- **王基督**（7000665）：「王基督」疑为「王基」（7000664）的脏数据：两条 lifespan 与 lifeStages 完全相同、同出「毌丘俭文钦起兵」事件。建议跳过本条。

## 五、本片特别提醒

- 朝代区间：三国 220—280。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/36
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
