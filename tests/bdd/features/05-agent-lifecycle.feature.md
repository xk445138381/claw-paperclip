# Feature: Agent 生命周期管理

> 用户角色：小团队技术负责人
> 优先级：P0
> 关联 API：`/api/companies/:id/agent-hires`, `/api/agents/:id/pause`, `/api/agents/:id/resume`, `/api/agents/:id/terminate`, `/api/agents/:id/approve`

## 背景

Agent 在雇佣审批通过后进入 `idle` 状态，后续可被暂停、恢复、终止。Board 管理员需要完整的 Agent 生命周期控制能力。

## 场景 1：Agent pause → resume 循环

```gherkin
Given 公司内存在一个 idle 状态的 Agent
When 管理员调用 pause 接口暂停该 Agent
Then Agent 状态应变为 "paused"
When 管理员调用 resume 接口恢复该 Agent
Then Agent 状态应恢复为非暂停状态
```

## 场景 2：Agent terminate 终止

```gherkin
Given 公司内存在一个 idle 状态的 Agent
When 管理员调用 terminate 接口终止该 Agent
Then Agent 状态应变为 "terminated"
```

## 场景 3：对已终止 Agent 操作应被拒绝

```gherkin
Given 一个已 terminated 的 Agent
When 管理员尝试 pause 该 Agent
Then 应返回 409 或 400 错误
```
