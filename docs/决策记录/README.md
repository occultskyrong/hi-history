# 架构决策记录（ADR）

本目录记录重大、可追溯且可能需要撤回的架构决定。ADR 解释“为什么这样选”，不把设计选择冒充为实现、验证或发布事实。

## 何时创建

以下情况应新增 ADR：系统边界或权威数据变化、持久化兼容与迁移、外部模型或权限、交付形态、不可逆接口契约，或撤回成本明显高的取舍。普通文字修订、局部实现细节和未形成取舍的探索不需要 ADR。

文件名为 `ADR-YYYYMMDD-<slug>.md`，例如 `ADR-20260826-local-save-authority.md`。新 ADR 默认是 `proposal`；选择后改为 `selected`。只有补充可定位的源码、测试/验收或发布证据后，才能依次标为 `implemented`、`verified`、`released`。决定被后续 ADR 替代时改为 `superseded`，并填写 `superseded_by`；该状态不参与现行决定裁决。

## 模板

```md
# ADR-YYYYMMDD-<slug>：<简短决定>

- 状态：proposal | selected | implemented | verified | released | superseded
- superseded_by：无 | ADR-YYYYMMDD-<slug>
- 日期：YYYY-MM-DD
- 负责人：
- 关联任务 / PR：

## 背景与问题

## 约束与非目标

## 候选项与取舍

## 决定

## 影响、风险与撤回条件

## 实现、验证与发布证据

## 未决项
```

状态含义以 [`docs/README.md`](../README.md) 为准。ADR 一旦被后续决定替代，应保留原文并链接新的 ADR，不重写历史结论。现行设计意图只由状态不是 `superseded` 的已选 ADR 约束。
