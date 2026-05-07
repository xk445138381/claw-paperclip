# Feature: 审批流程闭环

> 用户角色：小团队技术负责人
> 优先级：P0
> 关联 API：`/api/companies/:id/agent-hires`, `/api/approvals/:id/approve`, `/api/approvals/:id/reject`

## 背景

当公司启用 `requireBoardApprovalForNewAgents` 后，每次通过 `agent-hires` 创建 Agent 都会自动生成一个 `hire_agent` 审批。Board 需要审批通过后 Agent 才能正常工作，也可以拒绝不合适的雇佣请求。

## 场景 1：Agent 雇佣审批通过 → Agent 激活

```gherkin
Given 公司设置了 requireBoardApprovalForNewAgents
When 管理员通过 agent-hires 提交 Agent 雇佣申请
Then 系统应创建 status="pending_approval" 的 Agent
And 系统应自动创建 type="hire_agent" 的待审批 Approval
When 管理员调用 approve 接口批准该审批
Then 审批状态应变为 "approved"
And Agent 状态应从 "pending_approval" 变为 "idle"
```

## 场景 2：Agent 雇佣审批拒绝 → Agent 保持挂起

```gherkin
Given 已存在一个 type="hire_agent" 的待审批 Approval
When 管理员调用 reject 接口拒绝该审批
Then 审批状态应变为 "rejected"
And Agent 状态应保持 "pending_approval"
```

## 场景 3：重复审批幂等性

```gherkin
Given 已存在一个已被批准的 Approval
When 再次调用 approve 接口
Then 应返回 409 Conflict 或 400 错误
```
