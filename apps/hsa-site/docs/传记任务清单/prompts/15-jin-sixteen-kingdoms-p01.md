你是历史人物传记批量调度器。

本轮只跑一个分片：**15-jin-sixteen-kingdoms-p01**（晋与十六国 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/15-jin-sixteen-kingdoms-p01.json`
- 主归属分片：`jin-sixteen-kingdoms`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/15-jin-sixteen-kingdoms-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 15-jin-sixteen-kingdoms-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 15-jin-sixteen-kingdoms-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 15-jin-sixteen-kingdoms-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 15-jin-sixteen-kingdoms-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 司马炎 | 7000550 | jin-sixteen-kingdoms + three-kingdoms | `completion-three-kingdoms-0265-jin-53f8-9a6c-708e` |
| 2 | 陆抗 | 7000551 | jin-sixteen-kingdoms + three-kingdoms | `completion-three-kingdoms-0272-xiling-9646-6297` |
| 3 | 王濬 | 7000552 | jin-sixteen-kingdoms + three-kingdoms | `completion-three-kingdoms-0279-jin-invasion-738b-6fec` |
| 4 | 贾南风 | 7000692 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0290-wudi-death-8d3e-5357-98ce` |
| 5 | 刘渊 | 7000694 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0304-liuyuan-5218-6e0a` |
| 6 | 刘聪 | 7000695 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0311-yongjia-5218-806a` |
| 7 | 司马邺 | 7000697 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0316-changan-664b-610d-5e1d` |
| 8 | 王导 | 7000699 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0317-eastern-jin-738b-5bfc` |
| 9 | 王敦 | 7000700 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0322-wangdun-738b-6566` |
| 10 | 苏峻 | 7000701 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0327-sujun-82cf-5cfb` |
| 11 | 陶侃 | 7000702 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0327-sujun-9676-4f83` |
| 12 | 苻坚 | 7000703 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0383-feishui-82fb-575a` |
| 13 | 谢玄 | 7000704 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0383-feishui-8c22-7384` |
| 14 | 慕容垂 | 7000705 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0384-later-yan-6155-5bb9-5782` |
| 15 | 姚苌 | 7000706 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0385-later-qin-59da-82cc` |
| 16 | 拓跋珪 | 7000707 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0386-northern-wei-62d3-8dcb-73ea` |
| 17 | 孙恩 | 7000708 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0399-sunen-5b59-6069` |
| 18 | 刘裕 | 7000709 | jin-sixteen-kingdoms + southern-northern-dynasties | `completion-jin-sixteen-kingdoms-0399-sunen-5218-88d5` |
| 19 | 桓玄 | 7000710 | jin-sixteen-kingdoms | `completion-jin-sixteen-kingdoms-0403-huanxuan-6853-7384` |
| 20 | 拓跋焘 | 7000711 | jin-sixteen-kingdoms + southern-northern-dynasties | `completion-southern-northern-dynasties-0439-north-unified-62d3-8dcb-7118` |
| 21 | 李雄 | 7000712 | jin-sixteen-kingdoms | `corpus-674e-96c4` |
| 22 | 李特 | 7000713 | jin-sixteen-kingdoms | `corpus-674e-7279` |
| 23 | 罗尚 | 7000714 | jin-sixteen-kingdoms | `corpus-7f57-5c1a` |
| 24 | 石勒 | 7000715 | jin-sixteen-kingdoms | `corpus-77f3-52d2` |
| 25 | 刘曜 | 7000716 | jin-sixteen-kingdoms | `corpus-5218-66dc` |
| 26 | 张宾 | 7000717 | jin-sixteen-kingdoms | `corpus-5f20-5bbe` |
| 27 | 慕容皝 | 7000718 | jin-sixteen-kingdoms | `corpus-6155-5bb9-769d` |
| 28 | 慕容廆 | 7000719 | jin-sixteen-kingdoms | `corpus-6155-5bb9-5ec6` |
| 29 | 慕容翰 | 7000720 | jin-sixteen-kingdoms | `corpus-6155-5bb9-7ff0` |
| 30 | 桓温 | 7000721 | jin-sixteen-kingdoms | `corpus-6853-6e29` |
| 31 | 李势 | 7000722 | jin-sixteen-kingdoms | `corpus-674e-52bf` |
| 32 | 冉闵 | 7000723 | jin-sixteen-kingdoms | `corpus-5189-95f5` |
| 33 | 石祗 | 7000724 | jin-sixteen-kingdoms | `corpus-77f3-7957` |
| 34 | 刘显 | 7000725 | jin-sixteen-kingdoms | `corpus-5218-663e` |
| 35 | 王猛 | 7000726 | jin-sixteen-kingdoms | `corpus-738b-731b` |
| 36 | 慕容暐 | 7000727 | jin-sixteen-kingdoms | `corpus-6155-5bb9-6690` |
| 37 | 慕容评 | 7000728 | jin-sixteen-kingdoms | `corpus-6155-5bb9-8bc4` |
| 38 | 张天锡 | 7000729 | jin-sixteen-kingdoms | `corpus-5f20-5929-9521` |
| 39 | 苟苌 | 7000730 | jin-sixteen-kingdoms | `corpus-82df-82cc` |
| 40 | 梁熙 | 7000731 | jin-sixteen-kingdoms | `corpus-6881-7199` |
| 41 | 乞伏国仁 | 7000732 | jin-sixteen-kingdoms | `corpus-4e5e-4f0f-56fd-4ec1` |
| 42 | 乞伏乾归 | 7000733 | jin-sixteen-kingdoms | `corpus-4e5e-4f0f-4e7e-5f52` |
| 43 | 吕光 | 7000734 | jin-sixteen-kingdoms | `corpus-5415-5149` |
| 44 | 秃发乌孤 | 7000735 | jin-sixteen-kingdoms | `corpus-79c3-53d1-4e4c-5b64` |
| 45 | 秃发利鹿孤 | 7000736 | jin-sixteen-kingdoms | `corpus-79c3-53d1-5229-9e7f-5b64` |
| 46 | 慕容德 | 7000737 | jin-sixteen-kingdoms | `corpus-6155-5bb9-5fb7` |
| 47 | 慕容宝 | 7000738 | jin-sixteen-kingdoms | `corpus-6155-5bb9-5b9d` |
| 48 | 慕容超 | 7000739 | jin-sixteen-kingdoms | `corpus-6155-5bb9-8d85` |
| 49 | 李暠 | 7000740 | jin-sixteen-kingdoms | `corpus-674e-66a0` |
| 50 | 段业 | 7000741 | jin-sixteen-kingdoms | `corpus-6bb5-4e1a` |
| 51 | 沮渠蒙逊 | 7000742 | jin-sixteen-kingdoms | `corpus-6cae-6e20-8499-900a` |
| 52 | 沮渠男成 | 7000743 | jin-sixteen-kingdoms | `corpus-6cae-6e20-7537-6210` |
| 53 | 姚兴 | 7000744 | jin-sixteen-kingdoms | `corpus-59da-5174` |
| 54 | 吕隆 | 7000745 | jin-sixteen-kingdoms | `corpus-5415-9686` |
| 55 | 吕纂 | 7000746 | jin-sixteen-kingdoms | `corpus-5415-7e82` |
| 56 | 赫连勃勃 | 7000747 | jin-sixteen-kingdoms | `corpus-8d6b-8fde-52c3-52c3` |
| 57 | 檀韶 | 7000748 | jin-sixteen-kingdoms | `corpus-6a80-97f6` |
| 58 | 乞伏炽磐 | 7000749 | jin-sixteen-kingdoms | `corpus-4e5e-4f0f-70bd-78d0` |
| 59 | 秃发傉檀 | 7000750 | jin-sixteen-kingdoms | `corpus-79c3-53d1-5089-6a80` |
| 60 | 李歆 | 7000751 | jin-sixteen-kingdoms | `corpus-674e-6b46` |

## 五、本片特别提醒

- 朝代区间：晋与十六国 265—439。
- **本片有 5 位跨朝代人物**（「绑定朝代」列含加号）：司马炎、陆抗、王濬、刘裕、拓跋焘。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
