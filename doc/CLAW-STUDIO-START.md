# Claw Studio 上手指南（中文独立开发者）

5 分钟从零到验收：安装 → 创建公司 → 雇佣第一个 AI 员工 → 跑通 BDD。

---

> ## ⚠️ 启动铁律（避免反复 Load failed）
>
> 1. **只在仓库根目录执行 `pnpm dev`**。绝不要进 `ui/` 跑 `pnpm dev`——那只起 Vite，没有 API，前端会全部 `Load failed`。
> 2. **端口固定 `3000`**，访问地址 `http://127.0.0.1:3000`。配置写在 `~/.paperclip/instances/default/config.json` 的 `server.port`，不要随意改。
> 3. 启动前如不确定环境干净，先跑 `pnpm dev:clean`（会清理孤儿 Vite/sshd 进程 + 缓存）。
> 4. BDD 测试用独立临时实例（端口 3199），与本地 dev 互不干扰。
>
> 端口被占用时：`lsof -ti:3000 | xargs kill -9` 后再起。

---

## 环境要求

- **Node.js** 20+
- **pnpm** 9+
- **macOS / Linux**（Windows 可通过 WSL2 运行）

不需要安装 PostgreSQL —— 首次启动自动创建嵌入式数据库。

---

## 1. 安装与启动（1 分钟）

```bash
git clone <your-fork-url> clawstudio
cd clawstudio
pnpm install
pnpm dev
```

首次启动会自动：
1. 安装依赖
2. 初始化嵌入式 PGlite 数据库
3. 启动 API 服务器
4. 启动前端 UI（开发中间件模式，同源托管）

**端口约定（Claw Studio 固定）**：

| 用途 | 端口 |
|------|------|
| API + UI（开发模式，同源） | **`3000`** |
| BDD 测试临时实例 | `3199`（独立、互不干扰）|

如果 3000 被占用：`lsof -ti:3000 \| xargs kill -9`，再 `pnpm dev`。**不要换端口**——会让文档/工具/记忆又开始漂移。

启动成功后访问 **`http://127.0.0.1:3000`**。

### 常用命令

```bash
pnpm dev              # 完整开发环境（API + UI，监听模式）
pnpm dev:once         # 同上，但无文件监听
pnpm dev:wait         # 等待端口就绪（120s 超时）
pnpm dev:list         # 查看当前运行的开发实例
pnpm dev:stop         # 停止开发实例
pnpm dev:clean        # 清理开发数据 + IPC 残留
```

---

## 2. 创建你的第一家公司（2 分钟）

打开 `http://localhost:3101`，你会看到 4 步引导向导：

### Step 1 — 命名公司

输入公司名称，例如「独立开发工作室」。点击 **下一步**。

> 公司名称仅包含空白字符时按钮保持 disabled，防止误操作。

### Step 2 — 创建第一个智能体

系统自动为你生成一个默认 CEO 智能体：

- **名称**：CEO（可自行修改）
- **适配器**：Claude Code（也可选 Codex、Cursor、Gemini 等）

点击 **下一步** 使用默认配置。

### Step 3 — 分配起步任务

系统自动生成第一个任务标题，帮你验证智能体能正常工作。

点击 **下一步** 确认。

### Step 4 — 确认并启动

检查摘要：公司名称、智能体名称、任务标题。点击 **创建并打开任务**。

→ 你会跳转到 Issue 详情页，侧边栏显示公司名称。**你的 AI 公司已就绪！**

---

## 3. 第一个 BDD 验收（1 分钟）

Claw Studio 自带 18 个中文 BDD 场景（Gherkin + Playwright），覆盖核心用户流程。

```bash
# 运行所有 BDD 验收测试
pnpm test:bdd

# 带浏览器 UI 运行（调试用）
pnpm test:bdd:headed

# 运行单元测试
pnpm test
```

首次启动 BDD 测试会自动：
1. 创建临时 Paperclip 实例（端口 3199，独立数据库）
2. 运行 18 个场景文件、53 个测试
3. 测试完成后自动清理临时实例

> BDD 用 3199 与本地 dev 的 3000 完全隔离，可同时运行。

预期输出：

```
PASS (53) FAIL (0)
```

### 验证清单

| 检查项 | 命令 |
|--------|------|
| TypeScript 编译 | `pnpm -r typecheck` |
| 单元测试 | `pnpm test` |
| BDD 验收测试 | `pnpm test:bdd` |

---

## 4. 雇佣更多智能体

从侧边栏进入 **智能体** 页面，点击 **雇佣**：

1. **选择适配器**：Claude Code、Codex、Cursor、Gemini CLI、OpenCode、OpenClaw Gateway、HTTP、Process 等
2. **配置权限**：设置角色（CEO/CTO/工程师/QA 等）、汇报线、预算上限
3. **提交审批**：新雇佣需要 Board 审批（local_trusted 模式下自动通过）

### 支持的适配器一览

| 适配器 | 类型 | 适用场景 |
|--------|------|----------|
| Claude Code | CLI 本地 | 编码、架构设计 |
| Codex | CLI 本地 | 编码、支持快速模式 |
| Cursor | CLI 本地 | 编辑器集成 |
| Gemini CLI | CLI 本地 | Google 模型 |
| OpenCode | CLI 本地 | 开源模型编码 |
| OpenClaw Gateway | WebSocket | 远程/云端 Agent |
| HTTP | Webhook | 任意 HTTP 服务 |
| Process | 进程 | 脚本/命令行任务 |

---

## 5. 心跳启动：让智能体自主工作

智能体不会一直开着终端 —— 它们通过**心跳（Heartbeat）**机制定期自动唤醒：

```
Heartbeat 调度 → 检查公司目标 → 查看分配的任务 → 执行 → 汇报结果 → 休眠
```

- 在 Agent 详情页点击 **手动唤醒** 可以立即触发一次心跳
- 智能体的工作日志、花费、输出全部记录在 Issue 详情页

---

## 6. 下一步

- **阅读 README.md**：完整功能列表与架构图
- **阅读 AGENTS.md**：仓库结构与开发约定
- **阅读 doc/DEVELOPING.md**：Storybook、插件开发、Docker 部署
- **查看 BDD 场景**：`tests/bdd/features/` 下有 18 个中文验收用例
- **浏览 ROADMAP.md**：了解规划中的特性

---

## 常见问题

### Q: 端口 3000 被占用了怎么办？

```bash
# 查找占用进程
lsof -ti:3000

# 干净清理 + 重启
pnpm dev:clean && pnpm dev
```

> 不建议换其他端口。Claw Studio 约定固定 3000，避免文档/记忆/工具反复漂移。

### Q: 数据库在哪？

开发模式使用嵌入式 PGlite，数据存储在 `<repo>/data/` 目录下。删除该目录即可重置所有数据。

### Q: 如何切换部署模式？

默认 `local_trusted`（本地信任，无需登录）。切换为认证模式：

```bash
pnpm dev --bind lan          # 局域网私有认证
pnpm dev --bind tailnet      # Tailscale 网络认证
```

### Q: BDD 测试端口冲突？

```
lsof -ti:3199 | xargs kill -9   # 清理残留的 BDD 服务器
```

### Q: 如何清理所有临时测试实例？

```bash
rm -rf /var/folders/*/T/paperclip-bdd-home-*
```
