你是历史人物传记批量调度器。

本轮只跑一个分片：**05-zhou-p03**（周 · 第 3 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/05-zhou-p03.json`
- 主归属分片：`zhou`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/05-zhou-p03/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 05-zhou-p03`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 05-zhou-p03 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 05-zhou-p03 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 05-zhou-p03 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 晋文侯 | 7000164 | zhou | `corpus-664b-6587-4faf` |
| 2 | 郑武公 | 7000165 | zhou | `corpus-90d1-6b66-516c` |
| 3 | 秦襄公 | 7000166 | zhou | `corpus-79e6-8944-516c` |
| 4 | 秦文公 | 7000167 | zhou | `corpus-79e6-6587-516c` |
| 5 | 曲沃桓叔 | 7000168 | zhou | `corpus-66f2-6c83-6853-53d4` |
| 6 | 晋昭侯 | 7000169 | zhou | `corpus-664b-662d-4faf` |
| 7 | 晋孝侯 | 7000170 | zhou | `corpus-664b-5b5d-4faf` |
| 8 | 晋国人 | 7000171 | zhou | `corpus-664b-56fd-4eba` |
| 9 | 武姜 | 7000172 | zhou | `corpus-6b66-59dc` |
| 10 | 共叔段 | 7000173 | zhou | `corpus-5171-53d4-6bb5` |
| 11 | 祭仲 | 7000174 | zhou | `corpus-796d-4ef2` |
| 12 | 子封 | 7000175 | zhou | `corpus-5b50-5c01` |
| 13 | 祭足 | 7000176 | zhou | `corpus-796d-8db3` |
| 14 | 曲沃庄伯 | 7000177 | zhou | `corpus-66f2-6c83-5e84-4f2f` |
| 15 | 翼城国人 | 7000178 | zhou | `corpus-7ffc-57ce-56fd-4eba` |
| 16 | 曲沃军 | 7000179 | zhou | `corpus-66f2-6c83-519b` |
| 17 | 许庄公 | 7000180 | zhou | `corpus-8bb8-5e84-516c` |
| 18 | 齐僖公 | 7000181 | zhou | `corpus-9f50-50d6-516c` |
| 19 | 鲁隐公 | 7000182 | zhou | `corpus-9c81-9690-516c` |
| 20 | 许叔 | 7000183 | zhou | `corpus-8bb8-53d4` |
| 21 | 公孙获 | 7000184 | zhou | `corpus-516c-5b59-83b7` |
| 22 | 姬诵 | 7000187 | zhou | `completion-zhou--1043-wang-death-e542` |
| 23 | 管叔 | 7000188 | zhou | `completion-zhou--1041-sanjian-rebellion-f4a8` |
| 24 | 蔡叔 | 7000189 | zhou | `completion-zhou--1041-sanjian-rebellion-7a1c` |
| 25 | 武庚 | 7000190 | zhou | `completion-zhou--1041-sanjian-rebellion-e07b` |
| 26 | 召公 | 7000191 | zhou | `completion-zhou--1038-chengwang-luoyi-72e3` |
| 27 | 周康王 | 7000192 | zhou | `completion-zhou--995-kangwang-rule-ca60` |
| 28 | 周恭王 | 7000193 | zhou | `completion-zhou--910-gongwang-rule-17a1` |
| 29 | 周懿王 | 7000194 | zhou | `completion-zhou--890-yiwang-rule-2761` |
| 30 | 周孝王 | 7000195 | zhou | `completion-zhou--870-xiaowang-rule-d318` |
| 31 | 周夷王 | 7000196 | zhou | `completion-zhou--860-yiwang-rule-7655` |
| 32 | 周宣王 | 7000197 | zhou | `completion-zhou--828-gonghe-ends-7900` |
| 33 | 褒姒 | 7000198 | zhou | `completion-zhou--775-huangwang-shenhou-71c9` |
| 34 | 申后 | 7000199 | zhou | `completion-zhou--775-huangwang-shenhou-4d89` |
| 35 | 燕庄公 | 7000200 | zhou | `completion-zhou--664-qihuan-shanrong-6407` |
| 36 | 由余 | 7000201 | zhou | `completion-zhou--623-qin-mugong-3104` |
| 37 | 华元 | 7000202 | zhou | `completion-zhou--579-jin-chu-mibing-7c45` |
| 38 | 孙武 | 7000203 | zhou | `completion-zhou--514-helu-enthroned-a156` |
| 39 | 蔡昭侯 | 7000204 | zhou | `completion-zhou--506-zhaohou-chu-2b5c` |
| 40 | 周文王 | 7000205 | zhou | `zhou-person-1050` |
| 41 | 吕侯 | 7000206 | zhou | `zhou-person-950` |
| 42 | 非子 | 7000207 | zhou | `zhou-person-880` |
| 43 | 骊姬 | 7000208 | zhou | `zhou-person-670` |
| 44 | 太子申生 | 7000209 | zhou | `zhou-person-671` |
| 45 | 伍举 | 7000210 | zhou | `zhou-person-610` |
| 46 | 苏从 | 7000211 | zhou | `zhou-person-611` |
| 47 | 吴寿梦 | 7000212 | zhou | `zhou-person-550` |
| 48 | 白公胜 | 7000213 | zhou | `zhou-person-520` |
| 49 | 叶公 | 7000214 | zhou | `zhou-person-521` |
| 50 | 允常 | 7000215 | zhou | `zhou-person-500` |
| 51 | 智伯瑶 | 7000216 | zhou | `zhou-person-470` |
| 52 | 魏文侯 | 7000217 | zhou | `zhou-person-450` |
| 53 | 李悝 | 7000218 | zhou | `zhou-person-451` |
| 54 | 楚悼王 | 7000219 | zhou | `zhou-person-440` |
| 55 | 吴起 | 7000220 | zhou | `zhou-person-441` |
| 56 | 邹忌 | 7000221 | zhou | `zhou-person-431` |
| 57 | 秦献公 | 7000222 | zhou | `zhou-person-420` |
| 58 | 秦惠文王 | 7000223 | zhou | `zhou-person-360` |
| 59 | 苏秦 | 7000224 | zhou | `zhou-person-340` |
| 60 | 屈原 | 7000225 | zhou | `zhou-person-330` |

## 五、本片特别提醒

- 朝代区间：周 前1046—前256。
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
