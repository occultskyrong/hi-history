你是历史人物传记批量调度器。

本轮只跑一个分片：**24-tang-p03**（唐及同期东北、西南政权 · 第 3 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/24-tang-p03.json`
- 主归属分片：`tang`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/24-tang-p03/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 24-tang-p03`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 24-tang-p03 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 24-tang-p03 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 24-tang-p03 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 梁洛仁 | 7001173 | tang | `corpus-6881-6d1b-4ec1` |
| 2 | 柴绍 | 7001174 | tang | `corpus-67f4-7ecd` |
| 3 | 薛万均 | 7001175 | tang | `corpus-859b-4e07-5747` |
| 4 | 刘旻 | 7001176 | tang | `corpus-5218-65fb` |
| 5 | 刘兰 | 7001177 | tang | `corpus-5218-5170` |
| 6 | 李正宝 | 7001178 | tang | `corpus-674e-6b63-5b9d` |
| 7 | 王毛仲 | 7001180 | tang | `corpus-738b-6bdb-4ef2` |
| 8 | 薛崇简 | 7001181 | tang | `corpus-859b-5d07-7b80` |
| 9 | 史思明 | 7001182 | tang | `corpus-53f2-601d-660e` |
| 10 | 安庆绪 | 7001183 | tang | `corpus-5b89-5e86-7eea` |
| 11 | 朱泚 | 7001184 | tang | `corpus-6731-6cda` |
| 12 | 姚令言 | 7001185 | tang | `corpus-59da-4ee4-8a00` |
| 13 | 李晟 | 7001186 | tang | `corpus-674e-665f` |
| 14 | 浑瑊 | 7001187 | tang | `corpus-6d51-744a` |
| 15 | 王溥 | 7001188 | tang | `corpus-738b-6ea5` |
| 16 | 韩愈 | 7001189 | tang | `corpus-97e9-6108` |
| 17 | 李纯 | 7001190 | tang | `corpus-5510-5baa-5b97` |
| 18 | 皇甫镈 | 7001191 | tang | `corpus-7687-752b-9548` |
| 19 | 李昂 | 7001192 | tang | `corpus-5510-6587-5b97` |
| 20 | 李训 | 7001193 | tang | `corpus-674e-8bad` |
| 21 | 郑注 | 7001194 | tang | `corpus-90d1-6ce8` |
| 22 | 仇士良 | 7001195 | tang | `corpus-4ec7-58eb-826f` |
| 23 | 庞勋 | 7001197 | tang | `corpus-5e9e-52cb` |
| 24 | 康承训 | 7001198 | tang | `corpus-5eb7-627f-8bad` |
| 25 | 徐州守将 | 7001199 | tang | `corpus-5f90-5dde-5b88-5c06` |
| 26 | 韩全诲 | 7001200 | tang | `corpus-97e9-5168-8bf2` |
| 27 | 牛进达 | 7001202 | tang | `corpus-725b-8fdb-8fbe` |
| 28 | 郭孝恪 | 7001203 | tang | `corpus-90ed-5b5d-606a` |
| 29 | 突骑支 | 7001204 | tang | `corpus-7a81-9a91-652f` |
| 30 | 栗婆准 | 7001205 | tang | `corpus-6817-5a46-51c6` |
| 31 | 屈利啜 | 7001206 | tang | `corpus-5c48-5229-555c` |
| 32 | 婆伽利 | 7001207 | tang | `corpus-5a46-4f3d-5229` |
| 33 | 扶余义慈 | 7001208 | tang | `corpus-6276-4f59-4e49-6148` |
| 34 | 扶余隆 | 7001209 | tang | `corpus-6276-4f59-9686` |
| 35 | 扶余泰 | 7001210 | tang | `corpus-6276-4f59-6cf0` |
| 36 | 孙文思 | 7001211 | tang | `corpus-5b59-6587-601d` |
| 37 | 金法敏 | 7001212 | tang | `corpus-91d1-6cd5-654f` |
| 38 | 裴行俭 | 7001213 | tang | `corpus-88f4-884c-4fed` |
| 39 | 阿史那都支 | 7001214 | tang | `corpus-963f-53f2-90a3-90fd-652f` |
| 40 | 李遮匐 | 7001215 | tang | `corpus-674e-906e-5310` |
| 41 | 泥涅师师 | 7001216 | tang | `corpus-6ce5-6d85-5e08-5e08` |
| 42 | 韦待价 | 7001217 | tang | `corpus-97e6-5f85-4ef7` |
| 43 | 阎温古 | 7001218 | tang | `corpus-960e-6e29-53e4` |
| 44 | 李重俊 | 7001219 | tang | `corpus-674e-91cd-4fca` |
| 45 | 李多祚 | 7001220 | tang | `corpus-674e-591a-795a` |
| 46 | 武三思 | 7001221 | tang | `corpus-6b66-4e09-601d` |
| 47 | 武崇训 | 7001222 | tang | `corpus-6b66-5d07-8bad` |
| 48 | 韦后 | 7001223 | tang | `corpus-97e6-540e` |
| 49 | 安乐公主 | 7001224 | tang | `corpus-5b89-4e50-516c-4e3b` |
| 50 | 杨再思 | 7001225 | tang | `corpus-6768-518d-601d` |
| 51 | 刘仁景 | 7001226 | tang | `corpus-5218-4ec1-666f` |
| 52 | 金城公主 | 7001227 | tang | `corpus-91d1-57ce-516c-4e3b` |
| 53 | 弃隶缩赞 | 7001228 | tang | `corpus-5f03-96b6-7f29-8d5e` |
| 54 | 杨矩 | 7001229 | tang | `corpus-6768-77e9` |
| 55 | 默啜 | 7001230 | tang | `corpus-9ed8-555c` |
| 56 | 郝灵佺 | 7001231 | tang | `corpus-90dd-7075-4f7a` |
| 57 | 颉质略 | 7001232 | tang | `corpus-9889-8d28-7565` |
| 58 | 阙特勤 | 7001233 | tang | `corpus-9619-7279-52e4` |
| 59 | 默棘连 | 7001234 | tang | `corpus-9ed8-68d8-8fde` |
| 60 | 悉诺罗恭禄 | 7001235 | tang | `corpus-6089-8bfa-7f57-606d-7984` |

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
