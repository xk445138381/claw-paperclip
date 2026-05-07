# Feature: 资源上传

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/companies/:id/assets/images`, `/api/companies/:id/logo`, `/api/assets/:id/content`

## 背景

公司需要上传图片资源（logo、文档截图等）供 Agent 使用或页面展示。

## 场景 1：上传图片资源

```gherkin
Given 公司已存在
When 管理员上传一张图片（multipart form）
Then 应返回 201 且包含 assetId
And 资源类型应为 image
When 管理员通过 assetId 获取资源内容
Then 应返回 200 且内容一致
```

## 场景 2：上传公司 Logo

```gherkin
Given 公司已存在
When 管理员上传公司 Logo
Then 应返回 200/201
And 公司详情中应反映新 Logo
```

## 场景 3：上传空文件应被拒绝

```gherkin
Given 公司已存在
When 管理员上传空文件
Then 应返回 400 错误
```
