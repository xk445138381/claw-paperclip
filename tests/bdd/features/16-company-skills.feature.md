# Feature: 公司技能管理

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/skills`, `/api/companies/:id/skills/import`

## 背景

Skill 是 Agent 的专业能力模块，公司可以导入外部 Skill 或创建本地 Skill，扩展 Agent 的能力边界。

## 场景 1：Skill 列表查询

```gherkin
Given 公司已存在
When 管理员查询公司 Skill 列表
Then 应返回 200 且包含 Skill 数组
```

## 场景 2：导入外部 Skill

```gherkin
Given 公司已存在
When 管理员导入外部 Skill（指定 sourceUrl）
Then 应返回 200/201 且 Skill 已加入公司列表
And Skill 应标记来源为 external
```

## 场景 3：删除公司 Skill

```gherkin
Given 公司内已存在一个 Skill
When 管理员删除该 Skill
Then 应返回 200
And 公司 Skill 列表不再包含该 Skill
```
