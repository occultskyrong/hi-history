你是历史人物传记批量调度器。

本轮只跑一个分片：**34-yuan-p01**（元与北元 · 第 1 片 · 共 47 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/34-yuan-p01.json`
- 主归属分片：`yuan`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：47
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/34-yuan-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 34-yuan-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 34-yuan-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 34-yuan-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 34-yuan-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 铁穆耳 | 7001876 | yuan | `temur-khan` |
| 2 | 爱育黎拔力八达 | 7001877 | yuan | `ayurbarwada` |
| 3 | 硕德八剌 | 7001878 | yuan | `shidebala` |
| 4 | 燕帖木儿 | 7001879 | yuan | `el-temur` |
| 5 | 妥懽帖睦尔 | 7001880 | yuan | `toghon-temur` |
| 6 | 脱脱 | 7001881 | yuan | `toqto-a` |
| 7 | 刘福通 | 7001882 | yuan | `liu-futong` |
| 8 | 韩林儿 | 7001883 | yuan | `han-liner` |
| 9 | 郭守敬 | 7001884 | yuan | `corpus-90ed-5b88-656c` |
| 10 | 王恂 | 7001885 | yuan | `corpus-738b-6042` |
| 11 | 桑哥 | 7001886 | yuan | `corpus-6851-54e5` |
| 12 | 史弼 | 7001887 | yuan | `corpus-53f2-5f3c` |
| 13 | 高兴 | 7001888 | yuan | `corpus-9ad8-5174` |
| 14 | 亦黑迷失 | 7001889 | yuan | `corpus-4ea6-9ed1-8ff7-5931` |
| 15 | 海都 | 7001890 | yuan | `corpus-6d77-90fd` |
| 16 | 察八儿 | 7001891 | yuan | `corpus-5bdf-516b-513f` |
| 17 | 笃哇 | 7001892 | yuan | `corpus-7b03-54c7` |
| 18 | 徐寿辉 | 7001894 | yuan | `corpus-5f90-5bff-8f89` |
| 19 | 邹普胜 | 7001895 | yuan | `corpus-90b9-666e-80dc` |
| 20 | 张士诚 | 7001897 | yuan | `corpus-5f20-58eb-8bda` |
| 21 | 张士德 | 7001898 | yuan | `corpus-5f20-58eb-5fb7` |
| 22 | 陈友谅 | 7001899 | yuan | `corpus-9648-53cb-8c05` |
| 23 | 朱文正 | 7001901 | yuan | `corpus-6731-6587-6b63` |
| 24 | 李善长 | 7001902 | yuan | `corpus-674e-5584-957f` |
| 25 | 常遇春 | 7001903 | yuan | `corpus-5e38-9047-6625` |
| 26 | 明玉珍 | 7001904 | yuan | `corpus-660e-7389-73cd` |
| 27 | 李文忠 | 7001905 | yuan | `corpus-674e-6587-5fe0` |
| 28 | 买的里八剌 | 7001906 | yuan | `corpus-4e70-7684-91cc-516b-524c` |
| 29 | 元昭宗 | 7001907 | yuan | `corpus-5143-662d-5b97` |
| 30 | 王著 | 7001908 | yuan | `corpus-738b-8457` |
| 31 | 阿合马 | 7001909 | yuan | `corpus-963f-5408-9a6c` |
| 32 | 高和尚 | 7001910 | yuan | `corpus-9ad8-548c-5c1a` |
| 33 | 和礼霍孙 | 7001911 | yuan | `corpus-548c-793c-970d-5b59` |
| 34 | 姚燧 | 7001913 | yuan | `corpus-59da-71e7` |
| 35 | 李孟 | 7001914 | yuan | `corpus-674e-5b5f` |
| 36 | 哲别 | 7001917 | yuan | `yuan-person-fc35` |
| 37 | 窝阔台 | 7001918 | yuan | `yuan-person-caff` |
| 38 | 阔端 | 7001919 | yuan | `yuan-person-900e` |
| 39 | 萨迦班智达 | 7001920 | yuan | `yuan-person-a391` |
| 40 | 王坚 | 7001922 | yuan | `yuan-person-06cd` |
| 41 | 阿里不哥 | 7001924 | yuan | `yuan-person-1ada` |
| 42 | 刘整 | 7001925 | yuan | `yuan-person-157a` |
| 43 | 脱欢 | 7001928 | yuan | `yuan-person-5624` |
| 44 | 拜住 | 7001929 | yuan | `yuan-person-061a` |
| 45 | 郭子兴 | 7001930 | yuan | `yuan-person-c412` |
| 46 | 陈理 | 7001931 | yuan | `yuan-person-a717` |
| 47 | 爱猷识理达腊 | 7001932 | yuan | `yuan-person-40fa` |

## 五、本片特别提醒

- 朝代区间：元与北元 1271—1635。
- 留意跨朝代人物的实际年份，别被分片名带偏。
- 每个 LifeEntry **必须给出年份**：`temporal` 不得为 null，`start.year` 必须是整型；非史料明文系年的一律 `certainty:"probable"` + 必填 `temporalBasis`（写明 A 级/B 级依据）。
- 人物之间的关联、`claims[].subjectIds` 一律写**整型 id**，不要写人名。本人物写清单里的 `canonicalId`。
- `assessment.review.inputFingerprint` **留空字符串**，整理阶段不算指纹（复核环节才统一计算）。
- 不要登记 `index.json`（调度器统一做），不要改动其他人物目录。

## 六、完成后汇报

- 本片处理了哪些人物（name + canonicalId）
- 进度：已完成 X/47
- 本片耗时
- 单列：失败/跳过的人物及原因、单源条目、异说条目、推定年份条目
