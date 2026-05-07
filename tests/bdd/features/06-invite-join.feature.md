# Feature: 邀请-加入流程

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/invites`, `/api/invites/:token/accept`, `/api/companies/:id/join-requests/:id/approve`, `/api/join-requests/:id/claim-api-key`

## 背景

公司管理员创建邀请链接，外部 Agent 通过邀请 token 申请加入公司。加入请求需要 Board 审批，审批通过后 Agent 可以领取一次性 API Key 完成入职。

## 场景 1：Agent 邀请 → 加入 → 审批 → 领取 Key 全流程

```gherkin
Given 公司内存在一个有效的 Agent 邀请
When 外部 Agent 使用邀请 token 提交加入申请
Then 系统应创建 status="pending_approval" 的 JoinRequest
And 响应应包含 claimSecret 用于后续 Key 领取
When 管理员审批该 JoinRequest
Then JoinRequest 状态应变为 "approved"
And 系统应创建新的 Agent
When Agent 使用 claimSecret 领取 API Key
Then 应返回有效的 token 和 agentId
And 重复使用同一 claimSecret 应被拒绝
```

## 场景 2：拒绝加入申请

```gherkin
Given 存在一个 pending_approval 的 JoinRequest
When 管理员拒绝该 JoinRequest
Then JoinRequest 状态应变为 "rejected"
And 不应创建任何 Agent
```

## 场景 3：使用无效/过期 Token 加入

```gherkin
Given 使用一个不存在的邀请 token
When 外部 Agent 提交加入申请
Then 应返回 404 错误
```
