你是历史人物传记批量调度器。

本轮只跑一个分片：**19-southern-northern-dynasties-p01**（南北朝 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/19-southern-northern-dynasties-p01.json`
- 主归属分片：`southern-northern-dynasties`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/19-southern-northern-dynasties-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 19-southern-northern-dynasties-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 19-southern-northern-dynasties-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 19-southern-northern-dynasties-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 19-southern-northern-dynasties-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 萧道成 | 7000894 | southern-northern-dynasties | `completion-southern-northern-dynasties-0479-nanqi-8427-9053-6210` |
| 2 | 拓跋宏 | 7000895 | southern-northern-dynasties | `completion-southern-northern-dynasties-0493-luoyang-62d3-8dcb-5b8f` |
| 3 | 萧衍 | 7000896 | southern-northern-dynasties | `completion-southern-northern-dynasties-0502-liang-8427-884d` |
| 4 | 破六韩拔陵 | 7000897 | southern-northern-dynasties | `completion-southern-northern-dynasties-0523-six-garrisons-7834-516d-97e9-62d4-9675` |
| 5 | 尔朱荣 | 7000898 | southern-northern-dynasties | `completion-southern-northern-dynasties-0528-heyin-5c14-6731-8363` |
| 6 | 胡太后 | 7000899 | southern-northern-dynasties | `completion-southern-northern-dynasties-0528-heyin-80e1-592a-540e` |
| 7 | 高欢 | 7000900 | southern-northern-dynasties | `completion-southern-northern-dynasties-0534-wei-split-9ad8-6b22` |
| 8 | 宇文泰 | 7000901 | southern-northern-dynasties | `completion-southern-northern-dynasties-0534-wei-split-5b87-6587-6cf0` |
| 9 | 高洋 | 7000902 | southern-northern-dynasties | `completion-southern-northern-dynasties-0550-northern-qi-9ad8-6d0b` |
| 10 | 梁元帝 | 7000903 | southern-northern-dynasties | `completion-southern-northern-dynasties-0554-jiangling-6881-5143-5e1d` |
| 11 | 陈霸先 | 7000904 | southern-northern-dynasties | `completion-southern-northern-dynasties-0557-chen-9648-9738-5148` |
| 12 | 宇文觉 | 7000905 | southern-northern-dynasties | `completion-southern-northern-dynasties-0557-northern-zhou-5b87-6587-89c9` |
| 13 | 宇文护 | 7000906 | southern-northern-dynasties | `completion-southern-northern-dynasties-0557-northern-zhou-5b87-6587-62a4` |
| 14 | 陈宣帝 | 7000907 | southern-northern-dynasties | `completion-southern-northern-dynasties-0573-huainan-9648-5ba3-5e1d` |
| 15 | 吴明彻 | 7000908 | southern-northern-dynasties | `completion-southern-northern-dynasties-0573-huainan-5434-660e-5f7b` |
| 16 | 宇文邕 | 7000909 | southern-northern-dynasties | `completion-southern-northern-dynasties-0577-zhou-qi-5b87-6587-9095` |
| 17 | 高纬 | 7000910 | southern-northern-dynasties | `completion-southern-northern-dynasties-0577-zhou-qi-9ad8-7eac` |
| 18 | 萧琮 | 7000911 | southern-northern-dynasties | `completion-southern-northern-dynasties-0587-western-liang-8427-742e` |
| 19 | 陈后主 | 7000912 | southern-northern-dynasties | `completion-southern-northern-dynasties-0589-chen-fall-9648-540e-4e3b` |
| 20 | 杨坚 | 7000913 | southern-northern-dynasties + sui | `yang-jian` |
| 21 | 杨广 | 7000914 | southern-northern-dynasties + sui | `yang-guang` |
| 22 | 宋文帝 | 7000915 | southern-northern-dynasties | `corpus-5b8b-6587-5e1d` |
| 23 | 到彦之 | 7000916 | southern-northern-dynasties | `corpus-5230-5f66-4e4b` |
| 24 | 尹冲 | 7000917 | southern-northern-dynasties | `corpus-5c39-51b2` |
| 25 | 刘义恭 | 7000919 | southern-northern-dynasties | `corpus-5218-4e49-606d` |
| 26 | 王玄谟 | 7000920 | southern-northern-dynasties | `corpus-738b-7384-8c1f` |
| 27 | 萧斌 | 7000921 | southern-northern-dynasties | `corpus-8427-658c` |
| 28 | 杜道儁 | 7000922 | southern-northern-dynasties | `corpus-675c-9053-5101` |
| 29 | 刘劭 | 7000923 | southern-northern-dynasties | `corpus-5218-52ad` |
| 30 | 刘濬 | 7000924 | southern-northern-dynasties | `corpus-5218-6fec` |
| 31 | 张超之 | 7000925 | southern-northern-dynasties | `corpus-5f20-8d85-4e4b` |
| 32 | 王僧绰 | 7000926 | southern-northern-dynasties | `corpus-738b-50e7-7ef0` |
| 33 | 刘骏 | 7000927 | southern-northern-dynasties | `corpus-5218-9a8f` |
| 34 | 梁武帝 | 7000928 | southern-northern-dynasties | `corpus-6881-6b66-5e1d` |
| 35 | 曹景宗 | 7000929 | southern-northern-dynasties | `corpus-66f9-666f-5b97` |
| 36 | 韦叡 | 7000930 | southern-northern-dynasties | `corpus-97e6-53e1` |
| 37 | 元遥 | 7000931 | southern-northern-dynasties | `corpus-5143-9065` |
| 38 | 尔朱兆 | 7000932 | southern-northern-dynasties | `corpus-5c14-6731-5146` |
| 39 | 孙腾 | 7000933 | southern-northern-dynasties | `corpus-5b59-817e` |
| 40 | 侯景 | 7000934 | southern-northern-dynasties | `corpus-4faf-666f` |
| 41 | 王伟 | 7000935 | southern-northern-dynasties | `corpus-738b-4f1f` |
| 42 | 尉迟迥 | 7000936 | southern-northern-dynasties | `corpus-5c09-8fdf-8fe5` |
| 43 | 尉迟惇 | 7000937 | southern-northern-dynasties | `corpus-5c09-8fdf-60c7` |
| 44 | 韦孝宽 | 7000938 | southern-northern-dynasties | `corpus-97e6-5b5d-5bbd` |
| 45 | 北周宣帝 | 7000939 | southern-northern-dynasties | `corpus-5317-5468-5ba3-5e1d` |
| 46 | 北魏太武帝 | 7000940 | southern-northern-dynasties | `corpus-5317-9b4f-592a-6b66-5e1d` |
| 47 | 大檀 | 7000941 | southern-northern-dynasties | `corpus-5927-6a80` |
| 48 | 长孙翰 | 7000942 | southern-northern-dynasties | `corpus-957f-5b59-7ff0` |
| 49 | 刘子业 | 7000943 | southern-northern-dynasties | `corpus-5218-5b50-4e1a` |
| 50 | 刘彧 | 7000944 | southern-northern-dynasties | `corpus-5218-5f67` |
| 51 | 寿寂之 | 7000945 | southern-northern-dynasties | `corpus-5bff-5bc2-4e4b` |
| 52 | 刘子勋 | 7000946 | southern-northern-dynasties | `corpus-5218-5b50-52cb` |
| 53 | 北魏孝文帝 | 7000947 | southern-northern-dynasties | `corpus-5317-9b4f-5b5d-6587-5e1d` |
| 54 | 冯太后 | 7000948 | southern-northern-dynasties | `corpus-51af-592a-540e` |
| 55 | 元宏 | 7000949 | southern-northern-dynasties | `corpus-5143-5b8f` |
| 56 | 拓跋澄 | 7000950 | southern-northern-dynasties | `corpus-62d3-8dcb-6f84` |
| 57 | 萧正德 | 7000951 | southern-northern-dynasties | `corpus-8427-6b63-5fb7` |
| 58 | 柳仲礼 | 7000952 | southern-northern-dynasties | `corpus-67f3-4ef2-793c` |
| 59 | 邓琬 | 7000953 | southern-northern-dynasties | `corpus-9093-742c` |
| 60 | 沈攸之 | 7000954 | southern-northern-dynasties | `corpus-6c88-6538-4e4b` |

## 五、本片特别提醒

- 朝代区间：南北朝 420—589。
- **本片有 2 位跨朝代人物**（「绑定朝代」列含加号）：杨坚、杨广。这些人的事件分散在多个分片，必须逐个分片读取，否则相关事件会漏。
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
