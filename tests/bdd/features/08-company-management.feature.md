# Feature: 公司管理操作

> 用户角色：小团队技术负责人
> 优先级：P0
> 关联 API：`/api/companies/:id`, `/api/companies/:id/archive`

## 背景

公司创建后，管理员需要能更新公司名称、设置，以及归档不再使用的公司。

## 场景 1：更新公司名称和设置

```gherkin
Given 公司已存在
When 管理员更新公司名称
Then 应返回 200 且 name 已更新
When 管理员获取公司详情
Then 应反映最新名称
```

## 场景 2：归档公司

```gherkin
Given 公司已存在且状态为 active
When 管理员归档该公司
Then 应返回 200
And 公司状态应变为 archived
```

## 场景 3：删除公司

```gherkin
Given 公司已存在
When 管理员删除该公司
Then 应返回 200
And 再次获取该公司应返回 404
```
