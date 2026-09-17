你是历史人物传记批量调度器。

本轮只跑一个分片：**39-qing-p02**（后金与清 · 第 2 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/39-qing-p02.json`
- 主归属分片：`qing`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/39-qing-p02/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 39-qing-p02`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 39-qing-p02 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 39-qing-p02 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 39-qing-p02 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 索尼 | 7002184 | qing | `corpus-7d22-5c3c` |
| 2 | 遏必隆 | 7002185 | qing | `corpus-904f-5fc5-9686` |
| 3 | 苏克萨哈 | 7002186 | qing | `corpus-82cf-514b-8428-54c8` |
| 4 | 图理琛 | 7002188 | qing | `corpus-56fe-7406-741b` |
| 5 | 策凌 | 7002189 | qing | `corpus-7b56-51cc` |
| 6 | 伊立礼 | 7002190 | qing | `corpus-4f0a-7acb-793c` |
| 7 | 颙琰 | 7002191 | qing | `corpus-5609-5e86-5e1d-9899-7430` |
| 8 | 惠龄 | 7002192 | qing | `corpus-60e0-9f84` |
| 9 | 刘之协 | 7002193 | qing | `corpus-5218-4e4b-534f` |
| 10 | 宋之清 | 7002194 | qing | `corpus-5b8b-4e4b-6e05` |
| 11 | 聂杰人 | 7002195 | qing | `corpus-8042-6770-4eba` |
| 12 | 费奥多尔·戈洛文 | 7002196 | qing | `corpus-8d39-5965-591a-5c14-b7-6208-6d1b-6587` |
| 13 | 隆科多 | 7002197 | qing | `corpus-9686-79d1-591a` |
| 14 | 费扬古 | 7002199 | qing | `corpus-8d39-626c-53e4` |
| 15 | 硕岱 | 7002200 | qing | `corpus-7855-5cb1` |
| 16 | 阿南达 | 7002201 | qing | `corpus-963f-5357-8fbe` |
| 17 | 噶尔丹 | 7002202 | qing | `corpus-5676-5c14-4e39` |
| 18 | 胤禵 | 7002203 | qing | `corpus-80e4-79b5` |
| 19 | 延信 | 7002204 | qing | `corpus-5ef6-4fe1` |
| 20 | 噶尔弼 | 7002205 | qing | `corpus-5676-5c14-5f3c` |
| 21 | 策凌敦多布 | 7002206 | qing | `corpus-7b56-51cc-6566-591a-5e03` |
| 22 | 格桑嘉措 | 7002207 | qing | `corpus-683c-6851-5609-63aa` |
| 23 | 班第 | 7002209 | qing | `corpus-73ed-7b2c` |
| 24 | 永常 | 7002210 | qing | `corpus-6c38-5e38` |
| 25 | 萨喇尔 | 7002211 | qing | `corpus-8428-5587-5c14` |
| 26 | 达瓦齐 | 7002212 | qing | `corpus-8fbe-74e6-9f50` |
| 27 | 阿玉锡 | 7002213 | qing | `corpus-963f-7389-9521` |
| 28 | 兆惠 | 7002214 | qing | `corpus-5146-60e0` |
| 29 | 高天喜 | 7002215 | qing | `corpus-9ad8-5929-559c` |
| 30 | 鄂实 | 7002216 | qing | `corpus-9102-5b9e` |
| 31 | 三保 | 7002217 | qing | `corpus-4e09-4fdd` |
| 32 | 特通额 | 7002218 | qing | `corpus-7279-901a-989d` |
| 33 | 富德 | 7002219 | qing | `corpus-5bcc-5fb7` |
| 34 | 阿里衮 | 7002220 | qing | `corpus-963f-91cc-886e` |
| 35 | 霍集占 | 7002221 | qing | `corpus-970d-96c6-5360` |
| 36 | 布拉呢敦 | 7002222 | qing | `corpus-5e03-62c9-5462-6566` |
| 37 | 林爽文 | 7002223 | qing | `corpus-6797-723d-6587` |
| 38 | 庄大田 | 7002224 | qing | `corpus-5e84-5927-7530` |
| 39 | 孙景燧 | 7002225 | qing | `corpus-5b59-666f-71e7` |
| 40 | 王宗武 | 7002226 | qing | `corpus-738b-5b97-6b66` |
| 41 | 王作梅 | 7002227 | qing | `corpus-738b-4f5c-6885` |
| 42 | 马戛尔尼 | 7002228 | qing | `corpus-9a6c-621b-5c14-5c3c` |
| 43 | 司当东 | 7002229 | qing | `corpus-53f8-5f53-4e1c` |
| 44 | 乔治三世 | 7002230 | qing | `corpus-4e54-6cbb-4e09-4e16` |
| 45 | 和珅 | 7002231 | qing | `corpus-548c-73c5` |
| 46 | 杨秀清 | 7002232 | qing | `corpus-6768-79c0-6e05` |
| 47 | 石达开 | 7002233 | qing | `corpus-77f3-8fbe-5f00` |
| 48 | 向荣 | 7002234 | qing | `corpus-5411-8363` |
| 49 | 陆建瀛 | 7002235 | qing | `corpus-9646-5efa-701b` |
| 50 | 奕詝 | 7002236 | qing | `corpus-54b8-4e30` |
| 51 | 僧格林沁 | 7002237 | qing | `corpus-50e7-683c-6797-6c81` |
| 52 | 奕䜣 | 7002238 | qing | `corpus-5955-4723` |
| 53 | 巴夏礼 | 7002239 | qing | `corpus-5df4-590f-793c` |
| 54 | 额尔金 | 7002240 | qing | `corpus-989d-5c14-91d1` |
| 55 | 葛罗 | 7002241 | qing | `corpus-845b-7f57` |
| 56 | 文丰 | 7002242 | qing | `corpus-6587-4e30` |
| 57 | 慈安 | 7002243 | qing | `corpus-6148-5b89` |
| 58 | 肃顺 | 7002245 | qing | `corpus-8083-987a` |
| 59 | 载垣 | 7002246 | qing | `corpus-8f7d-57a3` |
| 60 | 端华 | 7002247 | qing | `corpus-7aef-534e` |

## 五、本片特别提醒

- 朝代区间：后金与清 1616—1912。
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
