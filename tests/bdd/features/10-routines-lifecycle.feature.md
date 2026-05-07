# Feature: 定时任务与触发器管理

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/routines`, `/api/routines/:id`, `/api/routine-triggers/:id`

## 背景

Routine 是定时/事件驱动的自动化任务，可配置 Trigger（调度触发或 Webhook 触发）。管理员需要完整的 Routine CRUD 和 Trigger 配置能力。

## 场景 1：Routine CRUD 完整生命周期

```gherkin
Given 公司内已存在 Agent
When 管理员创建 Routine（绑定 Agent + 设置 schedule）
Then 应返回 201 且 Routine 数据完整
When 管理员查询公司 Routine 列表
Then 列表中应包含刚创建的 Routine
When 管理员更新 Routine 的 schedule
Then 更新应成功
When 管理员删除该 Routine
Then 再次获取应返回 404
```

## 场景 2：创建 Webhook Trigger

```gherkin
Given 公司内已存在一个 Routine
When 管理员为该 Routine 创建 Webhook Trigger
Then 应返回 Trigger 对象且包含 publicId
And Trigger 的 routineId 应与 Routine 一致
When 管理员删除该 Trigger
Then 再次获取 Trigger 应返回 404
```

## 场景 3：手动触发 Routine Run

```gherkin
Given 公司内已存在一个 Routine
When 管理员手动触发该 Routine 执行
Then 应返回 200/202 且包含 run 对象
And run 状态应反映执行结果
```
