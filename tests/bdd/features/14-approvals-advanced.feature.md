# Feature: 审批高级操作

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/approvals`, `/api/approvals/:id/comments`, `/api/approvals/:id/request-revision`, `/api/approvals/:id/resubmit`

## 背景

除基本的 approve/reject 外，审批流程还支持请求修改（request-revision）、重新提交（resubmit）、评论交流等高级操作。

## 场景 1：审批评论交流

```gherkin
Given 存在一个待审批的 Approval
When 管理员在审批上添加评论
Then 应返回 201 且评论包含 body 内容
When 管理员查询审批评论列表
Then 列表中应包含刚添加的评论
```

## 场景 2：Request Revision → Resubmit 流程

```gherkin
Given 存在一个待审批的 Approval
When 管理员请求修改（request-revision）
Then 审批状态应变为 "revision_requested"
When 提交者重新提交（resubmit）修订后的审批
Then 审批状态应回到 "pending"
```

## 场景 3：按状态过滤审批列表

```gherkin
Given 公司内存在多个不同状态的 Approval
When 管理员按 status=pending 过滤审批列表
Then 应只返回 pending 状态的审批
```
