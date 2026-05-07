# Feature: 项目管理 CRUD

> 用户角色：小团队技术负责人
> 优先级：P0
> 关联 API：`/api/companies/:id/projects`, `/api/projects/:id`

## 背景

项目是公司内的核心组织单元，用于将 Issues 和 Agent 按业务目标分组。Board 管理员需要完整的项目 CRUD 能力。

## 场景 1：创建 → 列表 → 获取项目

```gherkin
Given 公司已存在
When 管理员创建新项目（设置 name + description）
Then 应返回 201 且项目数据完整
When 管理员查询公司项目列表
Then 列表中应包含刚创建的项目
When 管理员按 ID 获取项目
Then 应返回该项目详情
```

## 场景 2：更新项目信息

```gherkin
Given 公司内已存在一个项目
When 管理员更新项目 name 和 description
Then 应返回 200 且字段已更新
And 再次获取该项目应看到最新数据
```

## 场景 3：删除项目

```gherkin
Given 公司内已存在一个项目
When 管理员删除该项目
Then 应返回 200
And 再次获取该项目应返回 404
```
