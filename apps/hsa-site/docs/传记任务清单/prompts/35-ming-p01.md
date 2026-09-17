你是历史人物传记批量调度器。

本轮只跑一个分片：**35-ming-p01**（明与南明 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/35-ming-p01.json`
- 主归属分片：`ming`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/35-ming-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 35-ming-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 35-ming-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 35-ming-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 35-ming-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 朱元璋 | 7001874 | ming + yuan | `zhu-yuanzhang` |
| 2 | 徐达 | 7001900 | ming + yuan | `corpus-5f90-8fbe` |
| 3 | 朱允炆 | 7001935 | ming | `zhu-yunwen` |
| 4 | 朱棣 | 7001936 | ming | `zhu-di` |
| 5 | 郑和 | 7001937 | ming | `zheng-he` |
| 6 | 朱瞻基 | 7001938 | ming | `zhu-zhanji` |
| 7 | 朱祁镇 | 7001939 | ming | `zhu-qizhen` |
| 8 | 于谦 | 7001940 | ming | `yu-qian` |
| 9 | 朱见深 | 7001941 | ming | `zhu-jianshen` |
| 10 | 朱祐樘 | 7001942 | ming | `zhu-youtang` |
| 11 | 朱宸濠 | 7001943 | ming | `zhu-chenhao` |
| 12 | 朱厚熜 | 7001944 | ming | `zhu-houcong` |
| 13 | 俺答 | 7001945 | ming | `altan-khan` |
| 14 | 戚继光 | 7001946 | ming | `qi-jiguang` |
| 15 | 俞大猷 | 7001947 | ming | `yu-dayou` |
| 16 | 朱载垕 | 7001948 | ming | `zhu-zaihou` |
| 17 | 张居正 | 7001949 | ming | `zhang-juzheng` |
| 18 | 李如松 | 7001950 | ming | `li-rusong` |
| 19 | 杨应龙 | 7001951 | ming | `yang-yinglong` |
| 20 | 顾宪成 | 7001952 | ming | `gu-xiancheng` |
| 21 | 努尔哈赤 | 7001953 | ming + qing | `nurhaci` |
| 22 | 魏忠贤 | 7001954 | ming | `wei-zhongxian` |
| 23 | 李自成 | 7001955 | ming | `li-zicheng` |
| 24 | 朱由检 | 7001956 | ming + qing | `zhu-youjian` |
| 25 | 朱由崧 | 7001957 | ming | `zhu-yousong` |
| 26 | 傅友德 | 7001958 | ming | `fu-youde` |
| 27 | 沐英 | 7001959 | ming | `mu-ying` |
| 28 | 皇太极 | 7001960 | ming + qing | `hong-taiji` |
| 29 | 吴三桂 | 7001961 | ming + qing | `wu-sangui` |
| 30 | 多尔衮 | 7001962 | ming + qing | `dorgon` |
| 31 | 朱聿键 | 7001963 | ming | `corpus-6731-807f-952e` |
| 32 | 郑芝龙 | 7001964 | ming | `corpus-90d1-829d-9f99` |
| 33 | 李定国 | 7001965 | ming + qing | `corpus-674e-5b9a-56fd` |
| 34 | 尼堪 | 7001966 | ming | `corpus-5c3c-582a` |
| 35 | 孔有德 | 7001967 | ming + qing | `corpus-5b54-6709-5fb7` |
| 36 | 张献忠 | 7001968 | ming | `corpus-5f20-732e-5fe0` |
| 37 | 王通 | 7001970 | ming | `corpus-738b-901a` |
| 38 | 黎利 | 7001971 | ming | `corpus-9ece-5229` |
| 39 | 柳升 | 7001972 | ming | `corpus-67f3-5347` |
| 40 | 沐晟 | 7001973 | ming | `corpus-6c90-665f` |
| 41 | 杨士奇 | 7001974 | ming | `corpus-6768-58eb-5947` |
| 42 | 杨荣 | 7001975 | ming | `corpus-6768-8363` |
| 43 | 李琦 | 7001976 | ming | `corpus-674e-7426` |
| 44 | 罗汝敬 | 7001977 | ming | `corpus-7f57-6c5d-656c` |
| 45 | 严嵩 | 7001978 | ming | `corpus-4e25-5d69` |
| 46 | 严世蕃 | 7001979 | ming | `corpus-4e25-4e16-8543` |
| 47 | 徐阶 | 7001981 | ming | `corpus-5f90-9636` |
| 48 | 蓝道行 | 7001982 | ming | `corpus-84dd-9053-884c` |
| 49 | 邹应龙 | 7001983 | ming | `corpus-90b9-5e94-9f99` |
| 50 | 罗龙文 | 7001984 | ming | `corpus-7f57-9f99-6587` |
| 51 | 朱载坖 | 7001985 | ming | `corpus-660e-7a46-5b97` |
| 52 | 把汉那吉 | 7001987 | ming | `corpus-628a-6c49-90a3-5409` |
| 53 | 王崇古 | 7001988 | ming | `corpus-738b-5d07-53e4` |
| 54 | 赵全 | 7001989 | ming | `corpus-8d75-5168` |
| 55 | 吉能 | 7001990 | ming | `corpus-5409-80fd` |
| 56 | 昆都力哈 | 7001991 | ming | `corpus-6606-90fd-529b-54c8` |
| 57 | 高拱 | 7001992 | ming | `corpus-9ad8-62f1` |
| 58 | 袁崇焕 | 7001993 | ming + qing | `corpus-8881-5d07-7115` |
| 59 | 满桂 | 7001994 | ming | `corpus-6ee1-6842` |
| 60 | 祖大寿 | 7001995 | ming + qing | `corpus-7956-5927-5bff` |

## 五、本片特别提醒

- 朝代区间：明与南明 1368—1662。
- **本片有 11 位跨朝代人物**（「绑定朝代」列含加号）：朱元璋、徐达、努尔哈赤、朱由检、皇太极、吴三桂、多尔衮、李定国 等。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
