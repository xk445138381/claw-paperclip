import { test, expect } from "@playwright/test";

/**
 * BDD: Onboarding Step 3 — 任务标题输入校验。
 *
 * 完整 4 步向导流程由 onboarding.spec.ts 覆盖，Step 1 校验由
 * onboarding-step1-company-name.spec.ts 覆盖。本 spec 只盯 Step 3
 * "任务标题"输入的边界：
 *   - 仅空白字符必须被前端 disabled 守卫拦截（后端 createIssueSchema
 *     并没有 .trim()，所以前端守卫是仅有的防线）。
 *   - 中文 + emoji + 长文本（≤240）必须能正常输入并启用 Next。
 *
 * 角色：中文独立开发者，提交首个任务时常用中文/表情。
 *
 * 场景（中文 Gherkin）
 *   假设 我已完成 Step 1（公司名）与 Step 2（默认智能体），到达 Step 3
 *   当  任务标题为空或仅空白
 *   那么 "下一步" 按钮 disabled，无法前进
 *   且  当我输入中文 + emoji 标题
 *   那么 "下一步" 按钮 enabled
 *   且  当我输入 240 字符的超长标题
 *   那么 输入框接受全部字符，按钮仍 enabled（无前端截断）
 */

const STEP1_HEADING_RE = /Name your company|为你的公司命名|公司名称/i;
const STEP2_HEADING_RE = /Create your first agent|创建你的第一个智能体/i;
const STEP3_HEADING_RE = /Give it something to do|给它一个起步任务/i;
const NEXT_BUTTON_RE = /Next|下一步/i;

test.describe("Onboarding Step 3 — 任务标题边界校验", () => {
    test("空白拦截、中文+emoji 通过、超长不被截断", async ({ page }) => {
        test.setTimeout(180_000);

        const companyName = `Step3-${Date.now()}`;

        // —— 走完 Step 1 ——
        await page.goto("/onboarding");
        await expect(
            page.locator("h3").filter({ hasText: STEP1_HEADING_RE }),
        ).toBeVisible({ timeout: 10_000 });

        await page.getByTestId("onboarding-company-name").fill(companyName);
        await page.getByRole("button", { name: NEXT_BUTTON_RE }).click();

        // —— Step 2：保留默认智能体 + 默认适配器，等 adapterEnvLoading 完成 ——
        await expect(
            page.locator("h3").filter({ hasText: STEP2_HEADING_RE }),
        ).toBeVisible({ timeout: 30_000 });

        const step2Next = page.getByRole("button", { name: NEXT_BUTTON_RE });
        // adapterEnvLoading 期间按钮禁用；等待其变 enabled 再点击，避免 flake
        await expect(step2Next).toBeEnabled({ timeout: 120_000 });
        await step2Next.click();

        // —— Step 3：边界断言 ——
        await expect(
            page.locator("h3").filter({ hasText: STEP3_HEADING_RE }),
        ).toBeVisible({ timeout: 30_000 });

        const titleInput = page.getByTestId("onboarding-task-title");
        const nextButton = page.getByRole("button", { name: NEXT_BUTTON_RE });

        // (a) Step 3 自带预填任务标题（产品默认值），Next 应直接 enabled
        await expect(titleInput).not.toHaveValue("");
        await expect(nextButton).toBeEnabled();

        // (b) 用户清空标题后，Next 立即 disabled（前端守卫生效）
        await titleInput.clear();
        await expect(titleInput).toHaveValue("");
        await expect(nextButton).toBeDisabled();

        // (c) 仅空白（含全角空格 / Tab）仍 disabled
        await titleInput.fill("   \t　 ");
        await expect(nextButton).toBeDisabled();

        // (d) 中文 + emoji 触发 enable，并真实保留到输入框
        const localizedTitle = "调研竞品定价 🚀（一期）";
        await titleInput.fill(localizedTitle);
        await expect(titleInput).toHaveValue(localizedTitle);
        await expect(nextButton).toBeEnabled();

        // (e) 240 字符长标题不被前端截断，Next 仍 enabled
        //     选 240 是 createIssueImportSchema 的硬上限；createIssueSchema 本身
        //     没有 max，所以这里只验证"前端不动手截断"，不验证后端落库。
        const longTitle = "测试".repeat(120); // 240 chars
        await titleInput.fill(longTitle);
        await expect(titleInput).toHaveValue(longTitle);
        await expect(nextButton).toBeEnabled();
    });
});
