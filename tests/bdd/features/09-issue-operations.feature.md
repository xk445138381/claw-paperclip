# Feature: Issue 高级操作

> 用户角色：小团队技术负责人
> 优先级：P0
> 关联 API：`/api/companies/:id/issues`, `/api/issues/:id/children`, `/api/issues/:id/checkout`

## 背景

Issue 是核心任务单元。除基本 CRUD 外，还需要子任务拆分和过滤列表能力。

## 场景 1：Issue 列表过滤

```gherkin
Given 公司内存在多个不同 status 的 Issue
When 管理员按 status=todo 过滤 Issue 列表
Then 应只返回 status=todo 的 Issue
When 管理员按 assigneeAgentId 过滤
Then 应只返回分配给该 Agent 的 Issue
```

## 场景 2：创建子 Issue

```gherkin
Given 公司内已存在一个父 Issue
When 管理员创建子 Issue（设置 parentId）
Then 应返回 201 且子 Issue 关联到父 Issue
And 获取父 Issue 时应包含子 Issue 引用
```

## 场景 3：Issue Checkout 竞争

```gherkin
Given 公司内存在一个 todo 状态的 Issue 已分配给 Agent A
When Agent A 签出该 Issue（expectedStatuses 包含 todo）
Then 签出应成功，Issue 进入 in_progress
When Agent B 尝试签出已被 A 持有的 Issue
Then 应返回 409 Conflict
```
