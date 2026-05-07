# Feature: 密钥管理

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/secrets`, `/api/secrets/:id`, `/api/secrets/:id/rotate`

## 背景

Secret 管理 Agent 运行时的敏感配置（API Key、Token 等），支持创建、轮换、删除操作，确保凭证安全。

## 场景 1：Secret CRUD 生命周期

```gherkin
Given 公司已存在
When 管理员创建 Secret（设置 key + value）
Then 应返回 201 且 value 被脱敏（不返回原始值）
When 管理员查询公司 Secret 列表
Then 列表中应包含该 Secret（value 已脱敏）
When 管理员删除该 Secret
Then 再次获取列表不应包含该 Secret
```

## 场景 2：Secret 值轮换

```gherkin
Given 公司内已存在一个 Secret
When 管理员执行 Secret 轮换（rotate）
Then 应返回 200 且 Secret 已更新
```

## 场景 3：空 Key 校验

```gherkin
Given 公司已存在
When 管理员尝试创建 key 为空的 Secret
Then 应返回 400 错误
```
