# 贡献与协作

本项目当前维护历史世界交互游戏的架构与产品化基线。贡献应让后续实现者能分辨：什么只是提议，什么已经选定，以及什么已有源码或运行证据。

## 开始一项任务

1. 从 `README.md` 和 `docs/README.md` 确认当前阶段、权威文档和未决项。
2. 使用 `docs/协作任务模板.md` 记录目标、基线、读写范围、非目标、验收和交接人。
3. 在任务开始前创建一个分支：`<type>/YYMMDD_slug`，例如 `docs/260826_governance`。一项任务只使用一个分支。
4. 任务分支通过 PR 依次进入 `development`、`staging`、`production` 和 `master`；四个长期分支均不直接开发。

### 一次性初始化基线

当前旧式工作区固定基线为 `development@14006a1a88d475f937e844bbc0811a968baa7f7c`。由于资料已经在该检出中形成，不自动迁移、stash 或换分支；它只允许在用户分别授权后直接建立一次 `development` 基线。

允许进入该基线的精确清单为：`.gitignore`、`AGENTS.md`、`CONTRIBUTING.md`、`.github/PULL_REQUEST_TEMPLATE.md`、`README.md`、`docs/README.md`、`docs/游戏架构方案.html`、`docs/产品化技术方案.html`、`docs/模块化技术架构设计方案.html`、`docs/仓库治理与协作规范.html`、`docs/协作任务模板.md`、`docs/决策记录/README.md`。`LICENSE` 已在既有提交中，不重复纳入。清单外文件必须停止并另建任务。

初始化提交前仍须核对精确暂存范围和差异；提交、推送分别需要授权。推送后记录本地提交 SHA、`origin/development` SHA 和 `0/0` 同步结果，并将分支保护状态记为 `待配置` 或附上已验证证据。至此例外终止；所有新任务只能从最新、干净且已同步的 `development@SHA` 创建任务分支。

## 协作方式

- 默认一份检出只安排一位写作者。并行工作确有必要时，必须先在任务记录中登记任务、唯一分支、绝对路径、基线 SHA、精确读写范围、负责人和开始状态，并核对 `git worktree list --porcelain`，再使用注册的 Git worktree 隔离；不得在同一共享检出中多写者并行修改，也不得让两个 worktree 写入同一分支。
- worktree 工作结束后，应由负责人记录完成/交接/废弃状态、目标合并结果、未交接改动和 `git worktree list --porcelain` 复核结果；确认无需保留后再清理，并记录清理证据。
- 不接管或覆盖他人未提交改动；发现范围重叠、基线漂移或无法确认的生成物时，停止并在任务交接中说明。

## 文档和 ADR

文档的权威层级、状态定义与维护规则见 `docs/README.md`。专题设计必须说明其状态：`proposal`、`selected`、`implemented`、`verified`、`released` 或 `superseded`。其中 `selected` 仅表示决定已作出；只有源码、测试或运行证据才能分别支持后续状态。

重大架构取舍应新增 `docs/决策记录/ADR-YYYYMMDD-<slug>.md`，包括背景、候选项、决定、影响、撤回条件、状态和证据链接。被替代的 ADR 保留原文，状态改为 `superseded` 并填写 `superseded_by`。格式见该目录的说明。

## PR 与逐级提升

任务记录和 PR 必须互相链接，并记录任务 ID、PR URL、源分支与 HEAD SHA、目标分支与基线 SHA、评审人及批准证据。每次 `task → development → staging → production → master` 都是独立提升：分别记录 PR、验证条件、合并 SHA 和未验证边界，不得用前一级通过替代后一级验收。

## 交付边界

编辑、精确暂存、提交、推送、创建 PR、合并与发布均需分别获得授权并分别报告证据。提交时只暂存本任务文件：

```bash
git add -- <path...>
git diff --cached --check
git diff --cached --name-only
```

提交标题遵循中文 Conventional Commit：

```text
docs: 补充仓库治理协作规范
feat(world): 增加世界状态事件契约
fix(save): 修正回放顺序说明
```

可用类型为 `feat`、`fix`、`docs`、`refactor`、`test`、`chore`、`build`、`ci`、`perf`；`type` 和可选 scope 为英文，说明为中文。一次提交只表达一个可审查意图。

本仓库尚未引入源码、CI、Hook、发布脚本、依赖锁定策略、`VERSION` 或 `CHANGELOG`。贡献者不得借由本规范新增它们；出现源码与可执行验证需求后，再用独立 ADR 和任务评估。
