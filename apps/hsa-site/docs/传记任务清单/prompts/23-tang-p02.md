你是历史人物传记批量调度器。

本轮只跑一个分片：**23-tang-p02**（唐及同期东北、西南政权 · 第 2 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/23-tang-p02.json`
- 主归属分片：`tang`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/23-tang-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 23-tang-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 23-tang-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 23-tang-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 23-tang-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 李克用 | 7001106 | tang | `li-keyong` |
| 2 | 文成公主 | 7001110 | tang | `princess-wencheng` |
| 3 | 松赞干布 | 7001111 | tang | `songtsen-gampo` |
| 4 | 太平公主 | 7001112 | tang | `princess-taiping` |
| 5 | 房玄龄 | 7001113 | tang | `corpus-623f-7384-9f84` |
| 6 | 杜如晦 | 7001114 | tang | `corpus-675c-5982-6666` |
| 7 | 李承乾 | 7001115 | tang | `corpus-674e-627f-4e7e` |
| 8 | 夷男 | 7001116 | tang | `corpus-5937-7537` |
| 9 | 拔灼 | 7001117 | tang | `corpus-62d4-707c` |
| 10 | 李道宗 | 7001118 | tang | `corpus-674e-9053-5b97` |
| 11 | 阿史那社尔 | 7001119 | tang | `corpus-963f-53f2-90a3-793e-5c14` |
| 12 | 王皇后 | 7001120 | tang | `corpus-738b-7687-540e` |
| 13 | 萧淑妃 | 7001121 | tang | `corpus-8427-6dd1-5983` |
| 14 | 褚遂良 | 7001122 | tang | `corpus-891a-9042-826f` |
| 15 | 薛仁贵 | 7001123 | tang | `corpus-859b-4ec1-8d35` |
| 16 | 郭待封 | 7001124 | tang | `corpus-90ed-5f85-5c01` |
| 17 | 阿史那道真 | 7001125 | tang | `corpus-963f-53f2-90a3-9053-771f` |
| 18 | 李显 | 7001126 | tang | `corpus-674e-663e` |
| 19 | 王孝杰 | 7001127 | tang | `corpus-738b-5b5d-6770` |
| 20 | 李尽忠 | 7001128 | tang | `corpus-674e-5c3d-5fe0` |
| 21 | 孙万荣 | 7001129 | tang | `corpus-5b59-4e07-8363` |
| 22 | 赵文翙 | 7001130 | tang | `corpus-8d75-6587-7fd9` |
| 23 | 曹仁师 | 7001131 | tang | `corpus-66f9-4ec1-5e08` |
| 24 | 张玄遇 | 7001132 | tang | `corpus-5f20-7384-9047` |
| 25 | 李旦 | 7001133 | tang | `corpus-674e-65e6` |
| 26 | 张说 | 7001134 | tang | `corpus-5f20-8bf4` |
| 27 | 哥舒翰 | 7001135 | tang | `corpus-54e5-8212-7ff0` |
| 28 | 杨国忠 | 7001136 | tang | `corpus-6768-56fd-5fe0` |
| 29 | 崔乾祐 | 7001137 | tang | `corpus-5d14-4e7e-7950` |
| 30 | 李俶 | 7001138 | tang | `corpus-674e-4ff6` |
| 31 | 郭子仪 | 7001139 | tang | `corpus-90ed-5b50-4eea` |
| 32 | 回纥可汗 | 7001140 | tang | `corpus-56de-7ea5-53ef-6c57` |
| 33 | 李豫 | 7001141 | tang | `corpus-674e-8c6b` |
| 34 | 李承宏 | 7001142 | tang | `corpus-674e-627f-5b8f` |
| 35 | 大祚荣 | 7001143 | tang | `corpus-5927-795a-8363` |
| 36 | 崔忻 | 7001145 | tang | `corpus-5d14-5ffb` |
| 37 | 皮罗阁 | 7001146 | tang | `corpus-76ae-7f57-9601` |
| 38 | 阁罗凤 | 7001147 | tang | `corpus-9601-7f57-51e4` |
| 39 | 张虔陀 | 7001148 | tang | `corpus-5f20-8654-9640` |
| 40 | 异牟寻 | 7001149 | tang | `corpus-5f02-725f-5bfb` |
| 41 | 韦皋 | 7001151 | tang | `corpus-97e6-768b` |
| 42 | 大諲譔 | 7001152 | tang | `corpus-5927-8af2-8b54` |
| 43 | 骨咄禄 | 7001154 | tang | `corpus-9aa8-5484-7984` |
| 44 | 阿史德元珍 | 7001155 | tang | `corpus-963f-53f2-5fb7-5143-73cd` |
| 45 | 高开道 | 7001157 | tang | `corpus-9ad8-5f00-9053` |
| 46 | 格谦 | 7001158 | tang | `corpus-683c-8c26` |
| 47 | 李景 | 7001159 | tang | `corpus-674e-666f` |
| 48 | 高昙晟 | 7001160 | tang | `corpus-9ad8-6619-665f` |
| 49 | 李子通 | 7001161 | tang | `corpus-674e-5b50-901a` |
| 50 | 沈法兴 | 7001162 | tang | `corpus-6c88-6cd5-5174` |
| 51 | 毛文深 | 7001163 | tang | `corpus-6bdb-6587-6df1` |
| 52 | 乐伯通 | 7001164 | tang | `corpus-4e50-4f2f-901a` |
| 53 | 李百药 | 7001165 | tang | `corpus-674e-767e-836f` |
| 54 | 殷芊 | 7001166 | tang | `corpus-6bb7-828a` |
| 55 | 林士弘 | 7001167 | tang | `corpus-6797-58eb-5f18` |
| 56 | 林药师 | 7001168 | tang | `corpus-6797-836f-5e08` |
| 57 | 杨略 | 7001169 | tang | `corpus-6768-7565` |
| 58 | 王戎 | 7001170 | tang + three-kingdoms | `corpus-738b-620e` |
| 59 | 张善安 | 7001171 | tang | `corpus-5f20-5584-5b89` |
| 60 | 梁师都 | 7001172 | tang | `corpus-6881-5e08-90fd` |

## 五、本片特别提醒

- 朝代区间：唐及同期东北、西南政权 618—907（并立政权史事至926）。
- **本片有 1 位跨朝代人物**（「绑定朝代」列含加号）：王戎。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
