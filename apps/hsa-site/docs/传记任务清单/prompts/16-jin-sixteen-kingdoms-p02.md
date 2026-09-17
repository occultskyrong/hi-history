你是历史人物传记批量调度器。

本轮只跑一个分片：**16-jin-sixteen-kingdoms-p02**（晋与十六国 · 第 2 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/16-jin-sixteen-kingdoms-p02.json`
- 主归属分片：`jin-sixteen-kingdoms`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/16-jin-sixteen-kingdoms-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 16-jin-sixteen-kingdoms-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 16-jin-sixteen-kingdoms-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 16-jin-sixteen-kingdoms-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 16-jin-sixteen-kingdoms-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 乞伏暮末 | 7000752 | jin-sixteen-kingdoms | `corpus-4e5e-4f0f-66ae-672b` |
| 2 | 赫连定 | 7000753 | jin-sixteen-kingdoms | `corpus-8d6b-8fde-5b9a` |
| 3 | 赫连韦伐 | 7000754 | jin-sixteen-kingdoms | `corpus-8d6b-8fde-97e6-4f10` |
| 4 | 赫连昌 | 7000755 | jin-sixteen-kingdoms + southern-northern-dynasties | `corpus-8d6b-8fde-660c` |
| 5 | 慕璝 | 7000756 | jin-sixteen-kingdoms | `corpus-6155-749d` |
| 6 | 冯弘 | 7000757 | jin-sixteen-kingdoms | `corpus-51af-5f18` |
| 7 | 冯跋 | 7000758 | jin-sixteen-kingdoms | `corpus-51af-8dcb` |
| 8 | 沮渠牧犍 | 7000759 | jin-sixteen-kingdoms | `corpus-6cae-6e20-7267-728d` |
| 9 | 高云 | 7000760 | jin-sixteen-kingdoms | `corpus-9ad8-4e91` |
| 10 | 慕容熙 | 7000761 | jin-sixteen-kingdoms | `corpus-6155-5bb9-7199` |
| 11 | 羊祜 | 7000762 | jin-sixteen-kingdoms + three-kingdoms | `corpus-7f8a-795c` |
| 12 | 赵廞 | 7000764 | jin-sixteen-kingdoms | `corpus-8d75-5ede` |
| 13 | 祖逖 | 7000765 | jin-sixteen-kingdoms | `corpus-7956-9016` |
| 14 | 司马睿 | 7000766 | jin-sixteen-kingdoms | `corpus-664b-5143-5e1d` |
| 15 | 拓跋什翼犍 | 7000767 | jin-sixteen-kingdoms | `corpus-62d3-8dcb-4ec0-7ffc-728d` |
| 16 | 拓跋翳槐 | 7000768 | jin-sixteen-kingdoms | `corpus-62d3-8dcb-7ff3-69d0` |
| 17 | 慕容泓 | 7000769 | jin-sixteen-kingdoms | `corpus-6155-5bb9-6cd3` |
| 18 | 慕容冲 | 7000770 | jin-sixteen-kingdoms | `corpus-6155-5bb9-51b2` |
| 19 | 杨茂搜 | 7000771 | jin-sixteen-kingdoms | `corpus-6768-8302-641c` |
| 20 | 齐万年 | 7000772 | jin-sixteen-kingdoms | `corpus-9f50-4e07-5e74` |
| 21 | 谯纵 | 7000773 | jin-sixteen-kingdoms | `corpus-8c2f-7eb5` |
| 22 | 侯晖 | 7000774 | jin-sixteen-kingdoms | `corpus-4faf-6656` |
| 23 | 阳昧 | 7000775 | jin-sixteen-kingdoms | `corpus-9633-6627` |
| 24 | 毛璩 | 7000776 | jin-sixteen-kingdoms | `corpus-6bdb-74a9` |
| 25 | 毛瑾 | 7000777 | jin-sixteen-kingdoms | `corpus-6bdb-747e` |
| 26 | 王琼 | 7000778 | jin-sixteen-kingdoms | `corpus-738b-743c` |
| 27 | 谯明子 | 7000779 | jin-sixteen-kingdoms | `corpus-8c2f-660e-5b50` |
| 28 | 李腾 | 7000780 | jin-sixteen-kingdoms | `corpus-674e-817e` |
| 29 | 李流 | 7000781 | jin-sixteen-kingdoms | `corpus-674e-6d41` |
| 30 | 石季龙 | 7000782 | jin-sixteen-kingdoms | `corpus-77f3-5b63-9f99` |
| 31 | 徐光 | 7000783 | jin-sixteen-kingdoms | `corpus-5f90-5149` |
| 32 | 石鉴 | 7000784 | jin-sixteen-kingdoms | `corpus-77f3-9274` |
| 33 | 李农 | 7000785 | jin-sixteen-kingdoms | `corpus-674e-519c` |
| 34 | 苻健 | 7000786 | jin-sixteen-kingdoms | `corpus-82fb-5065` |
| 35 | 司马勋 | 7000787 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-52cb` |
| 36 | 苻苌 | 7000788 | jin-sixteen-kingdoms | `corpus-82fb-82cc` |
| 37 | 苻雄 | 7000789 | jin-sixteen-kingdoms | `corpus-82fb-96c4` |
| 38 | 周成 | 7000790 | jin-sixteen-kingdoms | `corpus-5468-6210` |
| 39 | 苻生 | 7000791 | jin-sixteen-kingdoms | `corpus-82fb-751f` |
| 40 | 苻法 | 7000792 | jin-sixteen-kingdoms | `corpus-82fb-6cd5` |
| 41 | 苻黄眉 | 7000793 | jin-sixteen-kingdoms | `corpus-82fb-9ec4-7709` |
| 42 | 慕容儁 | 7000794 | jin-sixteen-kingdoms | `corpus-6155-5bb9-5101` |
| 43 | 慕容恪 | 7000795 | jin-sixteen-kingdoms | `corpus-6155-5bb9-606a` |
| 44 | 阳骛 | 7000796 | jin-sixteen-kingdoms | `corpus-9633-9a9b` |
| 45 | 司马丕 | 7000797 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-4e15` |
| 46 | 司马奕 | 7000798 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-5955` |
| 47 | 褚蒜子 | 7000799 | jin-sixteen-kingdoms | `corpus-891a-849c-5b50` |
| 48 | 袁真 | 7000800 | jin-sixteen-kingdoms | `corpus-8881-771f` |
| 49 | 马隆 | 7000801 | jin-sixteen-kingdoms | `corpus-9a6c-9686` |
| 50 | 树机能 | 7000802 | jin-sixteen-kingdoms | `corpus-6811-673a-80fd` |
| 51 | 杨欣 | 7000803 | jin-sixteen-kingdoms | `corpus-6768-6b23` |
| 52 | 没骨能 | 7000804 | jin-sixteen-kingdoms | `corpus-6ca1-9aa8-80fd` |
| 53 | 猝跋韩 | 7000805 | jin-sixteen-kingdoms | `corpus-731d-8dcb-97e9` |
| 54 | 司马玮 | 7000806 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-73ae` |
| 55 | 司马亮 | 7000807 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-4eae` |
| 56 | 卫瓘 | 7000808 | jin-sixteen-kingdoms | `corpus-536b-74d8` |
| 57 | 司马泰 | 7000809 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-6cf0` |
| 58 | 司马衷 | 7000810 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-8877` |
| 59 | 杨骏 | 7000811 | jin-sixteen-kingdoms | `corpus-6768-9a8f` |
| 60 | 杨珧 | 7000812 | jin-sixteen-kingdoms | `corpus-6768-73e7` |

## 五、本片特别提醒

- 朝代区间：晋与十六国 265—439。
- **本片有 2 位跨朝代人物**（「绑定朝代」列含加号）：赫连昌、羊祜。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
