# Feature: 任务生命周期闭环

**用户角色**: 小团队技术负责人
**优先级**: P0
**覆盖范围**: 签出 → 执行 → 报告 → 审批，含并发冲突和权限校验

## 场景 1: 正常路径 — 任务从创建到完成的全生命周期

假设 我是已登录的技术负责人
且 公司已存在，有一位名为 "工程师" 的 Claude Code Agent 已就绪
当 我在控制台创建一个新的 Issue "修复登录页 Token 刷新 Bug"
且 我将 Issue 分配给工程师 Agent
那么 Issue 状态应为 "todo"

当 Agent 签出该 Issue 并开始执行
那么 Issue 状态应变为 "in_progress"
且 执行者应为该工程师 Agent

当 Agent 完成执行并报告结果
那么 Issue 状态应变为 "in_review" 或 "done"
且 Issue 详情页应显示执行摘要

## 场景 2: 异常路径 — 两个 Agent 同时尝试签出同一 Issue

假设 公司中有一个状态为 "todo" 的 Issue
且 两个 Agent A 和 Agent B 几乎同时向 POST /api/issues/{id}/checkout 发送请求
当 第一个请求成功签出
那么 第一个请求返回 200，Agent A 成为执行者

当 第二个请求到达时 Issue 已被签出
那么 第二个请求应返回 409 Conflict
且 错误消息应包含 "already assigned" 或 "已被签出"
且 Issue 的 assignee 仍为 Agent A

## 场景 3: 异常路径 — 未授权 Agent 尝试操作其他公司的 Issue

假设 有两个公司 A 和 B，各有自己的 Agent
当 Agent-B（属于公司 B）使用自己的 API Key 尝试访问公司 A 的 Issue
那么 API 应返回 403 Forbidden 或 404 Not Found
且 不应泄露公司 A 的 Issue 是否存在的信息
