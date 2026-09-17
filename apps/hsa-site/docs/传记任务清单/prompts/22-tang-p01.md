你是历史人物传记批量调度器。

本轮只跑一个分片：**22-tang-p01**（唐及同期东北、西南政权 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/22-tang-p01.json`
- 主归属分片：`tang`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/22-tang-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 22-tang-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 22-tang-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 22-tang-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 22-tang-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 李世民 | 7001046 | tang | `li-shimin` |
| 2 | 李建成 | 7001047 | tang | `li-jiancheng` |
| 3 | 李元吉 | 7001048 | tang | `li-yuanji` |
| 4 | 薛举 | 7001049 | tang | `xue-ju` |
| 5 | 刘文静 | 7001050 | tang | `liu-wenjing` |
| 6 | 殷开山 | 7001051 | tang | `yin-kaishan` |
| 7 | 薛仁杲 | 7001052 | tang | `xue-rengao` |
| 8 | 宗罗睺 | 7001053 | tang | `zong-luohou` |
| 9 | 王伯当 | 7001054 | tang | `wang-bodang` |
| 10 | 盛彦师 | 7001055 | tang | `sheng-yanshi` |
| 11 | 李轨 | 7001056 | tang | `li-gui` |
| 12 | 安兴贵 | 7001057 | tang | `an-xinggui` |
| 13 | 安修仁 | 7001058 | tang | `an-xiuren` |
| 14 | 刘武周 | 7001059 | tang | `liu-wuzhou` |
| 15 | 宋金刚 | 7001060 | tang | `song-jingang` |
| 16 | 裴寂 | 7001061 | tang | `pei-ji` |
| 17 | 尉迟敬德 | 7001062 | tang | `yuchi-jingde` |
| 18 | 屈突通 | 7001063 | tang | `qu-tutong` |
| 19 | 窦建德 | 7001064 | tang | `dou-jiande` |
| 20 | 秦叔宝 | 7001065 | tang | `qin-shubao` |
| 21 | 程知节 | 7001066 | tang | `cheng-zhijie` |
| 22 | 独孤修德 | 7001067 | tang | `dugu-xiude` |
| 23 | 刘黑闼 | 7001068 | tang | `liu-heita` |
| 24 | 李靖 | 7001069 | tang | `li-jing` |
| 25 | 李孝恭 | 7001070 | tang | `li-xiaogong` |
| 26 | 萧铣 | 7001071 | tang | `xiao-xian` |
| 27 | 李道玄 | 7001072 | tang | `li-daoxuan` |
| 28 | 魏征 | 7001073 | tang | `wei-zheng` |
| 29 | 诸葛德威 | 7001074 | tang | `zhuge-dewei` |
| 30 | 辅公祏 | 7001075 | tang | `fu-gongshi` |
| 31 | 杜伏威 | 7001076 | tang | `du-fuwei` |
| 32 | 杨文干 | 7001077 | tang | `yang-wengan` |
| 33 | 颉利可汗 | 7001078 | tang | `jieli-qaghan` |
| 34 | 长孙无忌 | 7001079 | tang | `zhangsun-wuji` |
| 35 | 麴文泰 | 7001080 | tang | `qu-wentai` |
| 36 | 李治 | 7001081 | tang | `li-zhi` |
| 37 | 苏定方 | 7001082 | tang | `su-dingfang` |
| 38 | 李勣 | 7001083 | tang | `li-ji` |
| 39 | 高藏 | 7001084 | tang | `gao-zang` |
| 40 | 徐敬业 | 7001085 | tang | `xu-jingye` |
| 41 | 武则天 | 7001086 | tang | `wu-zetian` |
| 42 | 张柬之 | 7001087 | tang | `zhang-jianzhi` |
| 43 | 李隆基 | 7001088 | tang | `li-longji` |
| 44 | 姚崇 | 7001089 | tang | `yao-chong` |
| 45 | 高仙芝 | 7001090 | tang | `gao-xianzhi` |
| 46 | 安禄山 | 7001091 | tang | `an-lushan` |
| 47 | 李亨 | 7001092 | tang | `li-heng` |
| 48 | 史朝义 | 7001093 | tang | `shi-chaoyi` |
| 49 | 杨炎 | 7001094 | tang | `yang-yan` |
| 50 | 侯君集 | 7001095 | tang | `hou-junji` |
| 51 | 李适 | 7001096 | tang | `li-shi` |
| 52 | 王叔文 | 7001097 | tang | `wang-shuwen` |
| 53 | 李诵 | 7001098 | tang | `li-song` |
| 54 | 裴度 | 7001099 | tang | `pei-du` |
| 55 | 李愬 | 7001100 | tang | `li-su` |
| 56 | 李炎 | 7001101 | tang | `li-yan` |
| 57 | 李德裕 | 7001102 | tang | `li-deyu` |
| 58 | 王仙芝 | 7001103 | tang | `wang-xianzhi` |
| 59 | 黄巢 | 7001104 | tang | `huang-chao` |
| 60 | 李儇 | 7001105 | tang | `li-xuan` |

## 五、本片特别提醒

- 朝代区间：唐及同期东北、西南政权 618—907（并立政权史事至926）。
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
