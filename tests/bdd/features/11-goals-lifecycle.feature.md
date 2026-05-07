# Feature: 目标管理 CRUD

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/goals`, `/api/goals/:id`

## 背景

Goal 是公司级别的战略目标，用于为 Agent 提供方向性指导和评估基准。

## 场景 1：Goal CRUD 完整生命周期

```gherkin
Given 公司已存在
When 管理员创建 Goal（设置 title + description）
Then 应返回 201 且 Goal 数据完整
When 管理员查询公司 Goal 列表
Then 列表中应包含刚创建的 Goal
When 管理员更新 Goal 的 title
Then 更新应成功
When 管理员删除该 Goal
Then 再次获取应返回 404
```

## 场景 2：Goal 按 ID 获取

```gherkin
Given 公司内已存在一个 Goal
When 管理员按 ID 获取该 Goal
Then 应返回 Goal 详情且包含 title 和 description
```

## 场景 3：空标题校验

```gherkin
Given 公司已存在
When 管理员尝试创建 title 为空的 Goal
Then 应返回 400 错误
```
