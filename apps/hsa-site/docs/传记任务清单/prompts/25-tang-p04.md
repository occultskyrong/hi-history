你是历史人物传记批量调度器。

本轮只跑一个分片：**25-tang-p04**（唐及同期东北、西南政权 · 第 4 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/25-tang-p04.json`
- 主归属分片：`tang`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/25-tang-p04/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 25-tang-p04`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 25-tang-p04 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 25-tang-p04 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 25-tang-p04 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 烛龙莽布支 | 7001236 | tang | `corpus-70db-9f99-83bd-5e03-652f` |
| 2 | 田元献 | 7001237 | tang | `corpus-7530-5143-732e` |
| 3 | 王君㚟 | 7001238 | tang | `corpus-738b-541b-369f` |
| 4 | 贾师顺 | 7001239 | tang | `corpus-8d3e-5e08-987a` |
| 5 | 张守珪 | 7001240 | tang | `corpus-5f20-5b88-73ea` |
| 6 | 李祎 | 7001241 | tang | `corpus-674e-794e` |
| 7 | 赵含章 | 7001242 | tang | `corpus-8d75-542b-7ae0` |
| 8 | 可突干 | 7001243 | tang | `corpus-53ef-7a81-5e72` |
| 9 | 李诗 | 7001244 | tang | `corpus-674e-8bd7` |
| 10 | 琐高 | 7001245 | tang | `corpus-7410-9ad8` |
| 11 | 李光弼 | 7001246 | tang | `corpus-674e-5149-5f3c` |
| 12 | 仆固怀恩 | 7001247 | tang | `corpus-4ec6-56fa-6000-6069` |
| 13 | 王思礼 | 7001248 | tang | `corpus-738b-601d-793c` |
| 14 | 鱼朝恩 | 7001249 | tang | `corpus-9c7c-671d-6069` |
| 15 | 尚结赞 | 7001250 | tang | `corpus-5c1a-7ed3-8d5e` |
| 16 | 崔汉衡 | 7001251 | tang | `corpus-5d14-6c49-8861` |
| 17 | 骆元光 | 7001252 | tang | `corpus-9a86-5143-5149` |
| 18 | 韩游瑰 | 7001253 | tang | `corpus-97e9-6e38-7470` |
| 19 | 柳浑 | 7001254 | tang | `corpus-67f3-6d51` |
| 20 | 论赞热 | 7001256 | tang | `corpus-8bba-8d5e-70ed` |
| 21 | 吴少阳 | 7001257 | tang | `corpus-5434-5c11-9633` |
| 22 | 吴元济 | 7001258 | tang | `corpus-5434-5143-6d4e` |
| 23 | 苏兆 | 7001259 | tang | `corpus-82cf-5146` |
| 24 | 侯惟清 | 7001260 | tang | `corpus-4faf-60df-6e05` |
| 25 | 杨元卿 | 7001261 | tang | `corpus-6768-5143-537f` |
| 26 | 李吉甫 | 7001262 | tang | `corpus-674e-5409-752b` |
| 27 | 李恒 | 7001263 | tang | `corpus-674e-6052` |
| 28 | 刘元鼎 | 7001264 | tang | `corpus-5218-5143-9f0e` |
| 29 | 论讷罗 | 7001265 | tang | `corpus-8bba-8bb7-7f57` |
| 30 | 张义潮 | 7001266 | tang | `corpus-5f20-4e49-6f6e` |
| 31 | 张义泽 | 7001267 | tang | `corpus-5f20-4e49-6cfd` |
| 32 | 李忱 | 7001268 | tang | `corpus-674e-5ff1` |
| 33 | 蔡袭 | 7001269 | tang | `corpus-8521-88ad` |
| 34 | 樊绰 | 7001270 | tang | `corpus-6a0a-7ef0` |
| 35 | 元惟德 | 7001271 | tang | `corpus-5143-60df-5fb7` |
| 36 | 杨思缙 | 7001272 | tang | `corpus-6768-601d-7f19` |
| 37 | 酋龙 | 7001273 | tang | `corpus-914b-9f99` |
| 38 | 严实 | 7001274 | tang | `corpus-4e25-5b9e` |
| 39 | 胡真 | 7001275 | tang | `corpus-80e1-771f` |
| 40 | 谢瞳 | 7001276 | tang | `corpus-8c22-77b3` |
| 41 | 王重荣 | 7001277 | tang | `corpus-738b-91cd-8363` |
| 42 | 王铎 | 7001278 | tang | `corpus-738b-94ce` |
| 43 | 朱全忠 | 7001279 | tang | `corpus-6731-5168-5fe0` |
| 44 | 李振 | 7001280 | tang | `corpus-674e-632f` |
| 45 | 独孤损 | 7001282 | tang | `corpus-72ec-5b64-635f` |
| 46 | 崔远 | 7001283 | tang | `corpus-5d14-8fdc` |
| 47 | 陆扆 | 7001284 | tang | `corpus-9646-6246` |
| 48 | 裴贽 | 7001285 | tang | `corpus-88f4-8d3d` |
| 49 | 赵崇 | 7001286 | tang | `corpus-8d75-5d07` |
| 50 | 王赞 | 7001287 | tang | `corpus-738b-8d5e` |
| 51 | 温彦博 | 7001289 | tang | `tang-person-f80c` |
| 52 | 许敬宗 | 7001290 | tang | `tang-person-4370` |
| 53 | 上官仪 | 7001291 | tang | `tang-person-1bba` |
| 54 | 李弘 | 7001292 | tang | `tang-person-c57a` |
| 55 | 李贤 | 7001293 | tang | `tang-person-8573` |
| 56 | 狄仁杰 | 7001294 | tang | `tang-person-b753` |
| 57 | 张昌宗 | 7001295 | tang | `tang-person-ac52` |
| 58 | 张易之 | 7001296 | tang | `tang-person-e638` |
| 59 | 宇文融 | 7001297 | tang | `tang-person-17d6` |
| 60 | 张九龄 | 7001298 | tang | `tang-person-e215` |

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
