# Claw Studio BDD 验收测试

## 约定

| 项目 | 说明 |
| :--- | :--- |
| **场景格式** | 中文 Gherkin（假设-当-那么-且），写在 `.feature.md` 文件中 |
| **自动化实现** | Playwright `.spec.ts`，与 feature 同号配对 |
| **目录** | `features/` 放场景文档，`specs/` 放 Playwright 实现 |
| **异常覆盖** | 每个核心用户场景至少 1 个正常路径 + 1 个失败/边界路径 |
| **用户角色** | 优先覆盖「中文独立开发者」「小团队技术负责人」 |

## 运行

```bash
# 运行所有 BDD 测试
pnpm test:bdd

# 带 UI 运行
pnpm test:bdd:headed
```

## 场景编号规则

`{两位序号}-{英文-slug}.feature.md`，对应 `{两位序号}-{英文-slug}.spec.ts`

## 编写规范

### Feature 文件 (.feature.md)

```markdown
# Feature: {功能名称}

**用户角色**: {角色}
**优先级**: P0/P1/P2

## 场景 1: 正常路径 — {简要描述}
...
## 场景 2: 异常路径 — {简要描述}
...
```

### Spec 文件 (.spec.ts)

- 文件头部用 JSDoc 标注 feature 文件对应关系
- 使用 `test.describe("BDD: {功能名称}", ...)` 分组
- 每个场景一个 `test("场景 N: ...", ...)` 
- 使用 `data-testid` 定位元素，双语正则匹配文案
- 场景 2 场景应使用 API 级别测试（无需 LLM）
