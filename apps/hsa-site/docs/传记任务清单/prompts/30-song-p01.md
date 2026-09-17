你是历史人物传记批量调度器。

本轮只跑一个分片：**30-song-p01**（宋与大理 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/30-song-p01.json`
- 主归属分片：`song`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/30-song-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 30-song-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 30-song-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 30-song-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 30-song-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 范仲淹 | 7001549 | song | `fan-zhongyan` |
| 2 | 王安石 | 7001550 | song | `wang-anshi` |
| 3 | 赵佶 | 7001551 | song | `zhao-ji` |
| 4 | 赵构 | 7001553 | song | `zhao-gou` |
| 5 | 岳飞 | 7001554 | song | `yue-fei` |
| 6 | 韩世忠 | 7001555 | song | `han-shizhong` |
| 7 | 梁氏 | 7001556 | song | `liang-shi` |
| 8 | 完颜宗弼 | 7001557 | song | `wanyan-zongbi` |
| 9 | 虞允文 | 7001558 | song | `yu-yunwen` |
| 10 | 赵昺 | 7001560 | song | `zhao-bing` |
| 11 | 张世杰 | 7001561 | song | `zhang-shijie` |
| 12 | 张弘范 | 7001562 | song | `zhang-hongfan` |
| 13 | 文天祥 | 7001563 | song | `wen-tianxiang` |
| 14 | 陆秀夫 | 7001564 | song | `lu-xiufu` |
| 15 | 李纲 | 7001565 | song | `li-gang` |
| 16 | 种师道 | 7001566 | song | `zhong-shidao` |
| 17 | 姚平仲 | 7001567 | song | `yao-pingzhong` |
| 18 | 张孝纯 | 7001568 | song | `zhang-xiaochun` |
| 19 | 王禀 | 7001569 | song | `wang-bing` |
| 20 | 张叔夜 | 7001570 | song | `zhang-shuye` |
| 21 | 李若水 | 7001571 | song | `li-ruoshui` |
| 22 | 张邦昌 | 7001572 | song | `zhang-bangchang` |
| 23 | 完颜宗望 | 7001573 | song | `wanyan-zongwang` |
| 24 | 完颜宗翰 | 7001574 | song | `wanyan-zonghan` |
| 25 | 王小波 | 7001575 | song | `wang-xiaobo` |
| 26 | 李顺 | 7001576 | song | `li-shun` |
| 27 | 司马光 | 7001578 | song | `sima-guang` |
| 28 | 张浚 | 7001580 | song | `zhang-jun` |
| 29 | 韩侂胄 | 7001581 | song | `han-tuozhou` |
| 30 | 贾似道 | 7001584 | song + yuan | `jia-sidao` |
| 31 | 蒙哥 | 7001585 | song + yuan | `mengge` |
| 32 | 吕文焕 | 7001586 | song | `lv-wenhuan` |
| 33 | 阿术 | 7001587 | song + yuan | `a-shu` |
| 34 | 忽必烈 | 7001588 | song + yuan | `kublai` |
| 35 | 段思平 | 7001589 | song | `corpus-6bb5-601d-5e73` |
| 36 | 高昇泰 | 7001590 | song | `corpus-9ad8-6607-6cf0` |
| 37 | 段正明 | 7001591 | song | `corpus-6bb5-6b63-660e` |
| 38 | 高泰明 | 7001592 | song | `corpus-9ad8-6cf0-660e` |
| 39 | 段正淳 | 7001593 | song | `corpus-6bb5-6b63-6df3` |
| 40 | 段兴智 | 7001594 | song | `corpus-6bb5-5174-667a` |
| 41 | 刘太后 | 7001597 | song | `corpus-5218-592a-540e` |
| 42 | 丁谓 | 7001598 | song | `corpus-4e01-8c13` |
| 43 | 王曾 | 7001599 | song | `corpus-738b-66fe` |
| 44 | 赵煦 | 7001600 | song | `corpus-5b8b-54f2-5b97` |
| 45 | 高太后 | 7001601 | song | `corpus-9ad8-592a-540e` |
| 46 | 章惇 | 7001602 | song | `corpus-7ae0-60c7` |
| 47 | 赵惇 | 7001603 | song | `corpus-8d75-60c7` |
| 48 | 赵汝愚 | 7001604 | song | `corpus-8d75-6c5d-611a` |
| 49 | 宪圣太皇太后吴氏 | 7001605 | song | `corpus-5baa-5723-592a-7687-592a-540e-5434-6c0f` |
| 50 | 关礼 | 7001607 | song | `corpus-5173-793c` |
| 51 | 郭杲 | 7001608 | song | `corpus-90ed-6772` |
| 52 | 潘罗支 | 7001609 | song + western-xia | `corpus-6f58-7f57-652f` |
| 53 | 李继迁 | 7001610 | song + western-xia | `corpus-674e-7ee7-8fc1` |
| 54 | 唃厮啰 | 7001611 | song | `corpus-5503-53ae-5570` |
| 55 | 李立遵 | 7001612 | song | `corpus-674e-7acb-9075` |
| 56 | 温逋奇 | 7001613 | song | `corpus-6e29-900b-5947` |
| 57 | 完颜宗辅 | 7001615 | song | `corpus-5b8c-989c-5b97-8f85` |
| 58 | 吕公著 | 7001617 | song | `corpus-5415-516c-8457` |
| 59 | 蔡京 | 7001619 | song | `corpus-8521-4eac` |
| 60 | 苏轼 | 7001620 | song | `corpus-82cf-8f7c` |

## 五、本片特别提醒

- 朝代区间：宋与大理 937—1279。
- **本片有 6 位跨朝代人物**（「绑定朝代」列含加号）：贾似道、蒙哥、阿术、忽必烈、潘罗支、李继迁。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
