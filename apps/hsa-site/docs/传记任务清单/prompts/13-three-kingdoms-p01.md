你是历史人物传记批量调度器。

本轮只跑一个分片：**13-three-kingdoms-p01**（三国 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/13-three-kingdoms-p01.json`
- 主归属分片：`three-kingdoms`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/13-three-kingdoms-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 13-three-kingdoms-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 13-three-kingdoms-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 13-three-kingdoms-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 13-three-kingdoms-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 费曜 | 7000573 | three-kingdoms | `corpus-8d39-66dc` |
| 2 | 夏侯玄 | 7000574 | three-kingdoms | `corpus-590f-4faf-7384` |
| 3 | 刘敏 | 7000575 | three-kingdoms | `corpus-5218-654f` |
| 4 | 杨伟 | 7000576 | three-kingdoms | `corpus-6768-4f1f` |
| 5 | 孙和 | 7000577 | three-kingdoms | `corpus-5b59-548c` |
| 6 | 孙霸 | 7000578 | three-kingdoms | `corpus-5b59-9738` |
| 7 | 全公主 | 7000579 | three-kingdoms | `corpus-5168-516c-4e3b` |
| 8 | 杨竺 | 7000580 | three-kingdoms | `corpus-6768-7afa` |
| 9 | 顾谭 | 7000581 | three-kingdoms | `corpus-987e-8c2d` |
| 10 | 顾承 | 7000582 | three-kingdoms | `corpus-987e-627f` |
| 11 | 吾粲 | 7000583 | three-kingdoms | `corpus-543e-7cb2` |
| 12 | 诸葛恪 | 7000584 | three-kingdoms | `corpus-8bf8-845b-606a` |
| 13 | 丁奉 | 7000585 | three-kingdoms | `corpus-4e01-5949` |
| 14 | 吕据 | 7000586 | three-kingdoms | `corpus-5415-636e` |
| 15 | 留赞 | 7000587 | three-kingdoms | `corpus-7559-8d5e` |
| 16 | 唐咨 | 7000588 | three-kingdoms | `corpus-5510-54a8` |
| 17 | 胡遵 | 7000589 | three-kingdoms | `corpus-80e1-9075` |
| 18 | 诸葛诞 | 7000590 | three-kingdoms | `corpus-8bf8-845b-8bde` |
| 19 | 王昶 | 7000591 | three-kingdoms | `corpus-738b-6636` |
| 20 | 毌丘俭 | 7000592 | three-kingdoms | `corpus-6bcc-4e18-4fed` |
| 21 | 全端 | 7000593 | three-kingdoms | `corpus-5168-7aef` |
| 22 | 留略 | 7000594 | three-kingdoms | `corpus-7559-7565` |
| 23 | 郭循 | 7000595 | three-kingdoms | `corpus-90ed-5faa` |
| 24 | 张嶷 | 7000596 | three-kingdoms | `corpus-5f20-5db7` |
| 25 | 陈泰 | 7000597 | three-kingdoms | `corpus-9648-6cf0` |
| 26 | 曹芳 | 7000598 | three-kingdoms | `corpus-66f9-82b3` |
| 27 | 郭太后 | 7000599 | three-kingdoms | `corpus-90ed-592a-540e` |
| 28 | 高柔 | 7000600 | three-kingdoms | `corpus-9ad8-67d4` |
| 29 | 李丰 | 7000601 | three-kingdoms | `corpus-674e-4e30` |
| 30 | 张缉 | 7000602 | three-kingdoms | `corpus-5f20-7f09` |
| 31 | 夏侯霸 | 7000603 | three-kingdoms | `corpus-590f-4faf-9738` |
| 32 | 诸葛直 | 7000608 | three-kingdoms | `corpus-8bf8-845b-76f4` |
| 33 | 王凌 | 7000609 | three-kingdoms | `corpus-738b-51cc` |
| 34 | 全怿 | 7000614 | three-kingdoms | `corpus-5168-603f` |
| 35 | 迷当 | 7000615 | three-kingdoms | `corpus-8ff7-5f53` |
| 36 | 朱然 | 7000616 | three-kingdoms | `corpus-6731-7136` |
| 37 | 曹真 | 7000617 | three-kingdoms | `corpus-66f9-771f` |
| 38 | 夏侯尚 | 7000618 | three-kingdoms | `corpus-590f-4faf-5c1a` |
| 39 | 郑泉 | 7000619 | three-kingdoms | `corpus-90d1-6cc9` |
| 40 | 宗瑋 | 7000620 | three-kingdoms | `corpus-5b97-744b` |
| 41 | 孙韶 | 7000621 | three-kingdoms | `corpus-5b59-97f6` |
| 42 | 张承 | 7000622 | three-kingdoms | `corpus-5f20-627f` |
| 43 | 周鲂 | 7000623 | three-kingdoms | `corpus-5468-9c82` |
| 44 | 曹休 | 7000624 | three-kingdoms | `corpus-66f9-4f11` |
| 45 | 朱桓 | 7000625 | three-kingdoms | `corpus-6731-6853` |
| 46 | 全琮 | 7000626 | three-kingdoms | `corpus-5168-742e` |
| 47 | 孙登 | 7000627 | three-kingdoms | `corpus-5b59-767b` |
| 48 | 公孙渊 | 7000628 | three-kingdoms | `corpus-516c-5b59-6e0a` |
| 49 | 张弥 | 7000629 | three-kingdoms | `corpus-5f20-5f25` |
| 50 | 许晏 | 7000630 | three-kingdoms | `corpus-8bb8-664f` |
| 51 | 贺达 | 7000631 | three-kingdoms | `corpus-8d3a-8fbe` |
| 52 | 顾雍 | 7000632 | three-kingdoms | `corpus-987e-96cd` |
| 53 | 薛综 | 7000633 | three-kingdoms | `corpus-859b-7efc` |
| 54 | 满宠 | 7000634 | three-kingdoms | `corpus-6ee1-5ba0` |
| 55 | 孙泰 | 7000635 | three-kingdoms | `corpus-5b59-6cf0` |
| 56 | 秦晃 | 7000636 | three-kingdoms | `corpus-79e6-6643` |
| 57 | 徐晃 | 7000646 | three-kingdoms | `completion-three-kingdoms-0222-cao-pi-fa-wu-747b1e41` |
| 58 | 潘璋 | 7000647 | three-kingdoms | `completion-three-kingdoms-0222-cao-pi-fa-wu-872aa970` |
| 59 | 李严 | 7000648 | three-kingdoms | `completion-three-kingdoms-0223-liu-bei-bai-di-7e52aad1` |
| 60 | 杨仪 | 7000650 | three-kingdoms | `completion-three-kingdoms-0234-wu-zhang-yuan-shi-3c447792` |

## 五、本片特别提醒

- 朝代区间：三国 220—280。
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
