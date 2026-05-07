# Feature: Agent 高级管理

> 用户角色：小团队技术负责人
> 优先级：P1
> 关联 API：`/api/agents/:id`, `/api/agents/:id/keys/:keyId`, `/api/agents/:id/permissions`, `/api/agents/:id/wakeup`

## 背景

除基本的 pause/resume/terminate 外，Agent 管理还包括更新属性、吊销 API Key、设置权限、手动唤醒等操作。

## 场景 1：更新 Agent 属性

```gherkin
Given 公司内存在一个 idle Agent
When 管理员更新 Agent 的 name、role、title
Then 应返回 200 且字段已更新
And 再次获取 Agent 应反映最新数据
```

## 场景 2：API Key 吊销

```gherkin
Given Agent 已有一把 API Key
When 管理员吊销该 Key
Then 应返回 200
And Agent Key 列表不应再包含该 Key
```

## 场景 3：手动唤醒 Agent

```gherkin
Given 公司内存在一个 idle Agent
When 管理员发送 wakeup 请求
Then 应返回 202
And 响应应包含 heartbeat run 对象
```
