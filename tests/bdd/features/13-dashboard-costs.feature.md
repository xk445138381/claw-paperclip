# Feature: 仪表盘与成本统计

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/dashboard`, `/api/companies/:id/costs/summary`, `/api/companies/:id/budgets`

## 背景

仪表盘提供公司运行概览，成本统计按 Agent、Provider、项目等维度展示消耗。公司级预算用于控制整体支出。

## 场景 1：Dashboard 摘要查询

```gherkin
Given 公司已存在且包含 Agent 和 Issue
When 管理员查询公司 Dashboard
Then 应返回 200 且包含公司状态摘要
```

## 场景 2：成本统计查询

```gherkin
Given 公司内已注入 cost events
When 管理员查询公司成本摘要
Then 应返回 200 且包含 totalCostCents 字段
When 管理员查询按 Agent 分组的成本
Then 应返回 200 且包含分组数据
When 管理员查询按 Provider 分组的成本
Then 应返回 200 且包含分组数据
```

## 场景 3：公司级预算设置

```gherkin
Given 公司已存在
When 管理员设置公司月度预算
Then 应返回 200
And 预算策略列表中应包含公司级策略
```
