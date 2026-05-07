# Feature: Issue 评论与文档

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/issues/:id/comments`, `/api/issues/:id/documents`, `/api/issues/:id/documents/:key`

## 背景

Issue 协作依赖评论交流和文档协作。Agent 和 Board 都可以在 Issue 上添加评论和操作文档。

## 场景 1：Issue 评论 CRUD

```gherkin
Given 公司内存在一个 Issue
When 管理员在 Issue 上添加评论
Then 应返回 201 且评论包含 body
When 管理员查询 Issue 评论列表
Then 列表中应包含刚添加的评论
```

## 场景 2：Issue 文档操作

```gherkin
Given 公司内存在一个 Issue
When 管理员 upsert Issue 文档（设置 key + content）
Then 应返回 200/201
When 管理员获取该文档
Then 应返回文档内容且 key 匹配
When 管理员删除该文档
Then 再次获取应返回 404
```

## 场景 3：空评论校验

```gherkin
Given 公司内存在一个 Issue
When 管理员尝试添加 body 为空的评论
Then 应返回 400 错误
```
