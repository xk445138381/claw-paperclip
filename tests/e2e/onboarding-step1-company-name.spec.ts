import { test, expect } from "@playwright/test";

/**
 * BDD: Onboarding Step 1 — 创建首个公司的输入校验。
 *
 * 完整 4 步向导流程由 onboarding.spec.ts 覆盖；本 spec 只锁住 Step 1
 * "公司名"输入的正路径与边界路径，作为防回归薄套件，避免其他改动
 * 意外解除空名守卫或允许仅空白字符进入 Step 2。
 *
 * 角色：中文独立开发者（首次跑 onboarding 的人）。
 *
 * 场景 1（正路径）
 *   假设 我打开 /onboarding 进入 Step 1
 *   当  我输入合法公司名并点击 Next
 *   那么 向导进入 Step 2"创建你的第一个智能体"，且后端已存在该公司
 *
 * 场景 2（边界 / 失败路径）
 *   假设 我打开 /onboarding 进入 Step 1
 *   当  公司名为空或仅含空白字符
 *   那么 Next 按钮处于 disabled 状态，按 Enter 不会前进
 *   且  /api/companies 列表中不应出现仅空白名的公司
 */

const STEP1_HEADING_RE = /Name your company|为你的公司命名|公司名称/i;
const STEP2_HEADING_RE = /Create your first agent|创建你的第一个智能体/i;
const NEXT_BUTTON_RE = /Next|下一步/i;

test.describe("Onboarding Step 1 — 公司名校验", () => {
    test("正路径：合法公司名可进入 Step 2", async ({ page }) => {
        test.setTimeout(60_000);

        const companyName = `Step1-OK-${Date.now()}`;

        await page.goto("/onboarding");
        await expect(
            page.locator("h3").filter({ hasText: STEP1_HEADING_RE }),
        ).toBeVisible({ timeout: 10_000 });

        await page.getByTestId("onboarding-company-name").fill(companyName);

        const nextButton = page.getByRole("button", { name: NEXT_BUTTON_RE });
        await expect(nextButton).toBeEnabled();
        await nextButton.click();

        await expect(
            page.locator("h3").filter({ hasText: STEP2_HEADING_RE }),
        ).toBeVisible({ timeout: 30_000 });

        // 后端确认公司已被创建
        const baseUrl = page.url().split("/").slice(0, 3).join("/");
        const res = await page.request.get(`${baseUrl}/api/companies`);
        expect(res.ok()).toBe(true);
        const companies = (await res.json()) as Array<{ name: string }>;
        expect(companies.some((c) => c.name === companyName)).toBe(true);
    });

    test("边界：空名 / 仅空白名都不能前进，也不会落库", async ({ page }) => {
        test.setTimeout(30_000);

        await page.goto("/onboarding");
        const heading = page.locator("h3").filter({ hasText: STEP1_HEADING_RE });
        await expect(heading).toBeVisible({ timeout: 10_000 });

        const nameInput = page.getByTestId("onboarding-company-name");
        const nextButton = page.getByRole("button", { name: NEXT_BUTTON_RE });

        // (a) 完全为空 → Next disabled
        await expect(nameInput).toHaveValue("");
        await expect(nextButton).toBeDisabled();

        // (b) 仅含空白 → 仍 disabled（companyName.trim() 为空）
        await nameInput.fill("   ");
        await expect(nextButton).toBeDisabled();

        // (c) Enter 也被前端守卫拦截：仍停留在 Step 1
        await nameInput.press("Enter");
        await expect(heading).toBeVisible();
        await expect(
            page.locator("h3").filter({ hasText: STEP2_HEADING_RE }),
        ).toHaveCount(0);

        // (d) 后端不应出现仅空白名的公司
        const baseUrl = page.url().split("/").slice(0, 3).join("/");
        const res = await page.request.get(`${baseUrl}/api/companies`);
        expect(res.ok()).toBe(true);
        const companies = (await res.json()) as Array<{ name: string }>;
        expect(companies.some((c) => c.name.trim() === "")).toBe(false);
    });
});
