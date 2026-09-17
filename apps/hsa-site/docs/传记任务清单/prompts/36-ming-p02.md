你是历史人物传记批量调度器。

本轮只跑一个分片：**36-ming-p02**（明与南明 · 第 2 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/36-ming-p02.json`
- 主归属分片：`ming`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/36-ming-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 36-ming-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 36-ming-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 36-ming-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 36-ming-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 何可刚 | 7001996 | ming | `corpus-4f55-53ef-521a` |
| 2 | 程维楧 | 7001997 | ming | `corpus-7a0b-7ef4-6967` |
| 3 | 金启倧 | 7001998 | ming | `corpus-91d1-542f-5027` |
| 4 | 赵率教 | 7001999 | ming | `corpus-8d75-7387-6559` |
| 5 | 杨麒 | 7002000 | ming | `corpus-6768-9e92` |
| 6 | 黑的儿火者 | 7002001 | ming | `corpus-9ed1-7684-513f-706b-8005` |
| 7 | 哈马力丁 | 7002002 | ming | `corpus-54c8-9a6c-529b-4e01` |
| 8 | 赛义德汗 | 7002004 | ming | `corpus-8d5b-4e49-5fb7-6c57` |
| 9 | 阿黑麻汗 | 7002005 | ming | `corpus-963f-9ed1-9ebb-6c57` |
| 10 | 阿布·巴克尔 | 7002006 | ming | `corpus-963f-5e03-b7-5df4-514b-5c14` |
| 11 | 满速儿汗 | 7002007 | ming | `corpus-6ee1-901f-513f-6c57` |
| 12 | 朱以海 | 7002008 | ming | `corpus-6731-4ee5-6d77` |
| 13 | 张国维 | 7002009 | ming | `corpus-5f20-56fd-7ef4` |
| 14 | 钱肃乐 | 7002010 | ming | `corpus-94b1-8083-4e50` |
| 15 | 张煌言 | 7002011 | ming | `corpus-5f20-714c-8a00` |
| 16 | 熊汝霖 | 7002012 | ming | `corpus-718a-6c5d-9716` |
| 17 | 马士英 | 7002013 | ming | `corpus-9a6c-58eb-82f1` |
| 18 | 朱聿鐭 | 7002014 | ming | `corpus-6731-807f-942d` |
| 19 | 苏观生 | 7002015 | ming | `corpus-82cf-89c2-751f` |
| 20 | 何吾驺 | 7002016 | ming | `corpus-4f55-543e-9a7a` |
| 21 | 顾元镜 | 7002017 | ming | `corpus-987e-5143-955c` |
| 22 | 朱由榔 | 7002018 | ming | `corpus-6731-7531-6994` |
| 23 | 张辅 | 7002020 | ming | `corpus-5f20-8f85` |
| 24 | 黄福 | 7002021 | ming | `corpus-9ec4-798f` |
| 25 | 陈洽 | 7002022 | ming | `corpus-9648-6d3d` |
| 26 | 毛文龙 | 7002024 | ming | `corpus-6bdb-6587-9f99` |
| 27 | 项忠 | 7002028 | ming | `corpus-9879-5fe0` |
| 28 | 原杰 | 7002029 | ming | `corpus-539f-6770` |
| 29 | 蓝玉 | 7002030 | ming | `corpus-84dd-7389` |
| 30 | 蒋瓛 | 7002031 | ming | `corpus-848b-74db` |
| 31 | 张翼 | 7002032 | ming | `corpus-5f20-7ffc` |
| 32 | 陈桓 | 7002033 | ming | `corpus-9648-6853` |
| 33 | 曹震 | 7002034 | ming | `corpus-66f9-9707` |
| 34 | 朱寿 | 7002035 | ming | `corpus-6731-5bff` |
| 35 | 何荣 | 7002036 | ming | `corpus-4f55-8363` |
| 36 | 詹徽 | 7002037 | ming | `corpus-8a79-5fbd` |
| 37 | 刘江 | 7002038 | ming | `corpus-5218-6c5f` |
| 38 | 马哈木 | 7002039 | ming | `corpus-9a6c-54c8-6728` |
| 39 | 脱里卜 | 7002040 | ming | `corpus-8131-91cc-535c` |
| 40 | 把秃孛罗 | 7002041 | ming | `corpus-628a-79c3-5b5b-7f57` |
| 41 | 唐赛儿 | 7002042 | ming | `corpus-5510-8d5b-513f` |
| 42 | 林三 | 7002043 | ming | `corpus-6797-4e09` |
| 43 | 董彦杲 | 7002044 | ming | `corpus-8463-5f66-6772` |
| 44 | 高凤 | 7002045 | ming | `corpus-9ad8-51e4` |
| 45 | 刘忠 | 7002046 | ming | `corpus-5218-5fe0` |
| 46 | 刘俊 | 7002047 | ming | `corpus-5218-4fca` |
| 47 | 曹钦 | 7002048 | ming | `corpus-66f9-94a6` |
| 48 | 曹吉祥 | 7002049 | ming | `corpus-66f9-5409-7965` |
| 49 | 吴瑾 | 7002050 | ming | `corpus-5434-747e` |
| 50 | 寇深 | 7002051 | ming | `corpus-5bc7-6df1` |
| 51 | 孙镗 | 7002052 | ming | `corpus-5b59-9557` |
| 52 | 马昂 | 7002053 | ming | `corpus-9a6c-6602` |
| 53 | 朱英 | 7002054 | ming | `corpus-6731-82f1` |
| 54 | 朱寘鐇 | 7002055 | ming | `corpus-6731-5bd8-9407` |
| 55 | 安惟学 | 7002056 | ming | `corpus-5b89-60df-5b66` |
| 56 | 姜汉 | 7002057 | ming | `corpus-59dc-6c49` |
| 57 | 杨一清 | 7002058 | ming | `corpus-6768-4e00-6e05` |
| 58 | 仇钺 | 7002059 | ming | `corpus-4ec7-94ba` |
| 59 | 何锦 | 7002060 | ming | `corpus-4f55-9526` |
| 60 | 周昂 | 7002061 | ming | `corpus-5468-6602` |

## 五、本片特别提醒

- 朝代区间：明与南明 1368—1662。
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
