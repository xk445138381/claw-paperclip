# 测试相关备忘

- Onboarding Step 3 的 `taskTitle` 默认带预填值（"Hire your first engineer ..."），
  写新 spec 不要 `expect(input).toHaveValue("")`，应先 `.clear()` 再断言。
- `createIssueSchema.title` 只有 `z.string().min(1)`，**没有 .trim() / .max()**，
  仅空白校验完全靠前端 `OnboardingWizard.tsx` 的 `disabled={!taskTitle.trim() || loading}`。
  若后续有任何后端入口直接调 `createIssueSchema`，记得补 trim 或显式拒绝，否则会落库空白标题。
- `createIssueImportSchema` 才有 `trim().min(1).max(240)`（位置：
  packages/shared/src/validators/issue.ts），仅供 portability/import 路径使用。
- E2E 在 Step 2 点 Next 前必须等 `adapterEnvLoading` 结束（按钮由 disabled→enabled），
  正确写法：`await expect(step2Next).toBeEnabled({ timeout: 120_000 })`，不要写死 sleep。
