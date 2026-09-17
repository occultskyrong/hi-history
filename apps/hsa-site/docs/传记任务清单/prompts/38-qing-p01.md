你是历史人物传记批量调度器。

本轮只跑一个分片：**38-qing-p01**（后金与清 · 第 1 片 · 共 60 人）。跑完即停，不要顺手往下接管其他分片。

## 一、先读手册

`apps/hsa-site/docs/人物传记整理-agent-prompt.md`，重点是「二、批量调度（主流程 prompt）」与「Sub Agent Prompt 模板」。
字段名、ID 规则、校验方式一律以手册为准；本 prompt 只提供清单与参数。

## 二、本轮参数

- 清单文件：`apps/hsa-site/docs/传记任务清单/batch/38-qing-p01.json`
- 主归属分片：`qing`（也是 `{dynasty}` 占位符的默认值）
- 本片人数：60
- 隔离状态与暂存根：`apps/hsa-site/out/biography-batches/38-qing-p01/`
- 公共 pool 容量：5。有至少 5 个 sub-agent 槽位时，所有 batch 合计最多 5 个 lease；平台可用槽位少于 5 时占满全部可用槽位并动态补位。模型与路由遵循当前会话/仓库规则，不由本 prompt 固定。

## 三、执行

1. 从仓库根目录运行 `node apps/hsa-site/scripts/biography-batch-control.mjs claim --batch 38-qing-p01`。它成功即自动开始；仅未知 batch、占用/损坏 lock 等真实阻塞才停止。不得 force 或删除 stale lock。
2. 建立 `queue`（pending 或可重试 failed）与 `running map`（slug → person owner token、pool lease token、Agent 句柄）；running/已有 lock 不得重试。公共 pool 容量为 5；pool-acquire 只创建 reserved lease，pool-start 才原子转成 running；`pool-status` 仅诊断。
3. fill 阶段：`while queue 非空 && running map.size < 实际容量`，只为当前需要填充的空槽对应人物严格执行 **pool-acquire → claim-person → pool-start → spawn**：先 `pool-acquire --batch 38-qing-p01 --owner <batchOwner> --slug <slug>` 拿 reserved lease；再 claim-person；person claim 失败立即 `pool-release --batch 38-qing-p01 --slug <slug> --lease <poolLease> --outcome cancelled` 补偿。person claim 成功后、spawn 前必须 `pool-start --batch 38-qing-p01 --owner <batchOwner> --slug <slug> --lease <poolLease>`，只有转成 running 才能 spawn；若其他 429 已开路，reserved lease 的 pool-start 拒绝，不得 spawn，释放 person lock、pool-release cancelled 并写 failed。Agent 未真正启动时，429 用 pool-release rate-limited，其他错误用 cancelled，且确保 person release/failed。绝不预先 claim 本批其余人物。替换：`{name}` `{slug}` `{personId}` `{dynasty}` `{batch}` `{personOwner}` `{poolLeaseToken}` `{outputDir}`。batch owner 只留在调度器，绝不传给 sub agent；sub agent 只处理已 pool-start 的 running lease，不 claim/state，只写其 outputDir，并在 finally release 两个已提供 token。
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
| 1 | 福临 | 7002121 | qing | `completion-qing-1643-shunzhi-987a-6cbb-5e1d` |
| 2 | 弘光帝 | 7002122 | qing | `completion-qing-1645-nanjing-5f18-5149-5e1d` |
| 3 | 玄烨 | 7002123 | qing | `completion-qing-1661-kangxi-5eb7-7199-5e1d` |
| 4 | 吴世璠 | 7002124 | qing | `completion-qing-1681-three-feudatories-end-5434-4e16-74a0` |
| 5 | 施琅 | 7002125 | qing | `completion-qing-1683-penghu-65bd-7405` |
| 6 | 郑克塽 | 7002126 | qing | `completion-qing-1683-penghu-90d1-514b-587d` |
| 7 | 胤禛 | 7002127 | qing | `completion-qing-1722-yongzheng-96cd-6b63-5e1d` |
| 8 | 弘历 | 7002128 | qing | `completion-qing-1757-dzungar-4e7e-9686-5e1d` |
| 9 | 阿睦尔撒纳 | 7002129 | qing | `completion-qing-1757-dzungar-963f-7766-5c14-6492-7eb3` |
| 10 | 旻宁 | 7002131 | qing | `completion-qing-1840-opium-war-9053-5149-5e1d` |
| 11 | 林则徐 | 7002132 | qing | `completion-qing-1840-opium-war-6797-5219-5f90` |
| 12 | 洪秀全 | 7002133 | qing | `completion-qing-1851-jintian-6d2a-79c0-5168` |
| 13 | 曾国荃 | 7002135 | qing | `completion-qing-1864-tianjing-66fe-56fd-8343` |
| 14 | 叶赫那拉·慈禧 | 7002136 | qing | `completion-qing-1901-boxer-protocol-6148-79a7-592a-540e` |
| 15 | 载湉 | 7002137 | qing | `completion-qing-1901-boxer-protocol-5149-7eea-5e1d` |
| 16 | 溥仪 | 7002138 | qing | `completion-qing-1912-abdication-5ba3-7edf-5e1d` |
| 17 | 隆裕太后 | 7002139 | qing | `completion-qing-1912-abdication-9686-88d5-592a-540e` |
| 18 | 代善 | 7002140 | qing | `corpus-4ee3-5584` |
| 19 | 索额图 | 7002141 | qing | `corpus-7d22-989d-56fe` |
| 20 | 佟国纲 | 7002142 | qing | `corpus-4f5f-56fd-7eb2` |
| 21 | 戈洛文 | 7002143 | qing | `corpus-6208-6d1b-6587` |
| 22 | 罗卜藏丹津 | 7002144 | qing | `corpus-7f57-535c-85cf-4e39-6d25` |
| 23 | 年羹尧 | 7002145 | qing | `corpus-5e74-7fb9-5c27` |
| 24 | 岳钟琪 | 7002146 | qing | `corpus-5cb3-949f-742a` |
| 25 | 林清 | 7002147 | qing | `corpus-6797-6e05` |
| 26 | 绵宁 | 7002148 | qing | `corpus-7ef5-5b81` |
| 27 | 李文成 | 7002149 | qing | `corpus-674e-6587-6210` |
| 28 | 邓廷桢 | 7002150 | qing | `corpus-9093-5ef7-6862` |
| 29 | 关天培 | 7002151 | qing | `corpus-5173-5929-57f9` |
| 30 | 耆英 | 7002152 | qing | `corpus-8006-82f1` |
| 31 | 伊里布 | 7002153 | qing | `corpus-4f0a-91cc-5e03` |
| 32 | 璞鼎查 | 7002154 | qing | `corpus-749e-9f0e-67e5` |
| 33 | 左宗棠 | 7002155 | qing | `corpus-5de6-5b97-68e0` |
| 34 | 刘锦棠 | 7002156 | qing | `corpus-5218-9526-68e0` |
| 35 | 阿古柏 | 7002157 | qing | `corpus-963f-53e4-67cf` |
| 36 | 李鸿章 | 7002158 | qing | `corpus-674e-9e3f-7ae0` |
| 37 | 李经方 | 7002159 | qing | `corpus-674e-7ecf-65b9` |
| 38 | 伊藤博文 | 7002160 | qing | `corpus-4f0a-85e4-535a-6587` |
| 39 | 陆奥宗光 | 7002161 | qing | `corpus-9646-5965-5b97-5149` |
| 40 | 康有为 | 7002162 | qing | `corpus-5eb7-6709-4e3a` |
| 41 | 谭嗣同 | 7002163 | qing | `corpus-8c2d-55e3-540c` |
| 42 | 袁世凯 | 7002164 | qing | `corpus-8881-4e16-51ef` |
| 43 | 李维钧 | 7002165 | qing | `corpus-674e-7ef4-94a7` |
| 44 | 刘铭传 | 7002166 | qing | `corpus-5218-94ed-4f20` |
| 45 | 杨昌濬 | 7002167 | qing | `corpus-6768-660c-6fec` |
| 46 | 张之洞 | 7002168 | qing | `corpus-5f20-4e4b-6d1e` |
| 47 | 盛宣怀 | 7002169 | qing | `corpus-76db-5ba3-6000` |
| 48 | 载泽 | 7002170 | qing | `corpus-8f7d-6cfd` |
| 49 | 赵尔丰 | 7002171 | qing | `corpus-8d75-5c14-4e30` |
| 50 | 端方 | 7002172 | qing | `corpus-7aef-65b9` |
| 51 | 蒲殿俊 | 7002173 | qing | `corpus-84b2-6bbf-4fca` |
| 52 | 罗纶 | 7002174 | qing | `corpus-7f57-7eb6` |
| 53 | 陈开 | 7002175 | qing | `corpus-9648-5f00` |
| 54 | 李文茂 | 7002176 | qing | `corpus-674e-6587-8302` |
| 55 | 梁培友 | 7002177 | qing | `corpus-6881-57f9-53cb` |
| 56 | 杜文秀 | 7002178 | qing | `corpus-675c-6587-79c0` |
| 57 | 褚永昌 | 7002179 | qing | `corpus-891a-6c38-660c` |
| 58 | 岑毓英 | 7002180 | qing | `corpus-5c91-6bd3-82f1` |
| 59 | 玉科 | 7002181 | qing | `corpus-7389-79d1` |
| 60 | 鳌拜 | 7002183 | qing | `corpus-9ccc-62dc` |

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
