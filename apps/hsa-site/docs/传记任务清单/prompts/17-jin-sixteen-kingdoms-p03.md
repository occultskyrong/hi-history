你是历史人物传记批量调度器。

本轮只跑一个分片：**17-jin-sixteen-kingdoms-p03**（晋与十六国 · 第 3 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/17-jin-sixteen-kingdoms-p03.json`
- 主归属分片：`jin-sixteen-kingdoms`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/17-jin-sixteen-kingdoms-p03/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 17-jin-sixteen-kingdoms-p03`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 17-jin-sixteen-kingdoms-p03 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 17-jin-sixteen-kingdoms-p03 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 17-jin-sixteen-kingdoms-p03 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 杨济 | 7000813 | jin-sixteen-kingdoms | `corpus-6768-6d4e` |
| 2 | 司马伦 | 7000814 | jin-sixteen-kingdoms | `corpus-8d75-738b-53f8-9a6c-4f26` |
| 3 | 司马肜 | 7000815 | jin-sixteen-kingdoms | `corpus-6881-738b-53f8-9a6c-809c` |
| 4 | 周处 | 7000816 | jin-sixteen-kingdoms | `corpus-5468-5904` |
| 5 | 孟观 | 7000817 | jin-sixteen-kingdoms | `corpus-5b5f-89c2` |
| 6 | 解系 | 7000818 | jin-sixteen-kingdoms | `corpus-89e3-7cfb` |
| 7 | 孙秀 | 7000819 | jin-sixteen-kingdoms | `corpus-5b59-79c0` |
| 8 | 司马冏 | 7000820 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-518f` |
| 9 | 司马颖 | 7000821 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-9896` |
| 10 | 司马颙 | 7000822 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-9899` |
| 11 | 司马乂 | 7000823 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-4e42` |
| 12 | 司马越 | 7000824 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-8d8a` |
| 13 | 祁弘 | 7000825 | jin-sixteen-kingdoms | `corpus-7941-5f18` |
| 14 | 宋冑 | 7000826 | jin-sixteen-kingdoms | `corpus-5b8b-5191` |
| 15 | 司马纂 | 7000827 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-7e82` |
| 16 | 司马炽 | 7000828 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-70bd` |
| 17 | 赵染 | 7000829 | jin-sixteen-kingdoms | `corpus-8d75-67d3` |
| 18 | 麴允 | 7000830 | jin-sixteen-kingdoms | `corpus-9eb4-5141` |
| 19 | 殷凯 | 7000831 | jin-sixteen-kingdoms | `corpus-6bb7-51ef` |
| 20 | 索綝 | 7000832 | jin-sixteen-kingdoms | `corpus-7d22-7d9d` |
| 21 | 司马模 | 7000833 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-6a21` |
| 22 | 张平 | 7000834 | jin-sixteen-kingdoms | `corpus-5f20-5e73` |
| 23 | 樊雅 | 7000835 | jin-sixteen-kingdoms | `corpus-6a0a-96c5` |
| 24 | 陈川 | 7000836 | jin-sixteen-kingdoms | `corpus-9648-5ddd` |
| 25 | 李头 | 7000837 | jin-sixteen-kingdoms | `corpus-674e-5934` |
| 26 | 石虎 | 7000838 | jin-sixteen-kingdoms | `corpus-77f3-864e` |
| 27 | 钱凤 | 7000839 | jin-sixteen-kingdoms | `corpus-94b1-51e4` |
| 28 | 王含 | 7000840 | jin-sixteen-kingdoms | `corpus-738b-542b` |
| 29 | 沈充 | 7000841 | jin-sixteen-kingdoms | `corpus-6c88-5145` |
| 30 | 温峤 | 7000842 | jin-sixteen-kingdoms | `corpus-6e29-5ce4` |
| 31 | 司马绍 | 7000843 | jin-sixteen-kingdoms | `corpus-53f8-9a6c-7ecd` |
| 32 | 刘遐 | 7000844 | jin-sixteen-kingdoms | `corpus-5218-9050` |
| 33 | 苏逸 | 7000845 | jin-sixteen-kingdoms | `corpus-82cf-9038` |
| 34 | 苏硕 | 7000846 | jin-sixteen-kingdoms | `corpus-82cf-7855` |
| 35 | 韩晃 | 7000847 | jin-sixteen-kingdoms | `corpus-97e9-6643` |
| 36 | 张健 | 7000848 | jin-sixteen-kingdoms | `corpus-5f20-5065` |
| 37 | 滕含 | 7000849 | jin-sixteen-kingdoms | `corpus-6ed5-542b` |
| 38 | 李汤 | 7000850 | jin-sixteen-kingdoms | `corpus-674e-6c64` |
| 39 | 王允之 | 7000851 | jin-sixteen-kingdoms | `corpus-738b-5141-4e4b` |
| 40 | 李闳 | 7000852 | jin-sixteen-kingdoms | `corpus-674e-95f3` |
| 41 | 王恺 | 7000856 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-277-af2383184d2c` |
| 42 | 石崇 | 7000857 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-277-3c8a26d7367e` |
| 43 | 江统 | 7000858 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-292-45b7b50dbde8` |
| 44 | 郝散 | 7000859 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-294-9c6c68732af8` |
| 45 | 郝元度 | 7000860 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-294-9c885e5b1826` |
| 46 | 司马遹 | 7000861 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-299-a5bf58510e76` |
| 47 | 张方 | 7000862 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-304-e8199b244923` |
| 48 | 王弥 | 7000863 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-307-f4ccd59ac252` |
| 49 | 刘和 | 7000864 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-310-14e2e3524f01` |
| 50 | 王浚 | 7000865 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-312-2e8f4276e8fb` |
| 51 | 段疾陆眷 | 7000866 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-312-261f56ba792e` |
| 52 | 刘琨 | 7000867 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-313-43c222500bb5` |
| 53 | 司马衍 | 7000868 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-325-d45509b7a621` |
| 54 | 庾亮 | 7000869 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-325-8572f18e45b2` |
| 55 | 庾太后 | 7000870 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-325-c4251a55e194` |
| 56 | 祖约 | 7000871 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-328-c3c72664ea0c` |
| 57 | 石世 | 7000872 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-348-01e275f6497e` |
| 58 | 石遵 | 7000873 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-348-ed5a797ab4b2` |
| 59 | 苻洪 | 7000874 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-352-713d336f6158` |
| 60 | 姚襄 | 7000875 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-355-c718df3f9823` |

## 五、本片特别提醒

- 朝代区间：晋与十六国 265—439。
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
