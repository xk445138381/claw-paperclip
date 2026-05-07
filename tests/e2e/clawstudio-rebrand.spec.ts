import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";

/**
 * Claw Studio rebrand smoke.
 *
 * Targets the four user-visible surfaces called out for verification:
 *  1) CompanyExport — README preview reflects the Claw Studio rebrand
 *  2) CLI: `clawstudio env-lab` --help advertises Claw Studio instance id
 *  3) CLI: `clawstudio feedback` subcommands and config copy use Claw Studio
 *  4) Static rebrand anchors for non-routable surfaces:
 *     - acpx-local storybook fixture skill labels
 *     - InviteUxLab page (rendered via Vitest only — see InviteUxLab.test.tsx)
 *
 * Why some surfaces are checked statically rather than via page.goto:
 * - InviteUxLab is a non-routable dev/UX fixture component (no `<Route>` entry),
 *   so it cannot be navigated to with Playwright. Component behavior is owned
 *   by ui/src/pages/InviteUxLab.test.tsx.
 * - The acpx-local storybook stories only render under Storybook, which is not
 *   booted by the e2e webServer. We anchor the rebrand via a deterministic file
 *   read so the same Playwright run still catches accidental regressions.
 */

const SPEC_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SPEC_DIR, "..", "..");

interface CreatedCompany {
    id: string;
    name: string;
    issuePrefix: string;
}

function runCli(args: string): string {
    return execSync(`pnpm --silent clawstudio ${args}`, {
        cwd: REPO_ROOT,
        encoding: "utf8",
        env: {
            ...process.env,
            // env-lab/feedback --help do not connect to the server; isolate any
            // accidental local config writes from the developer's home.
            PAPERCLIP_HOME: process.env.PAPERCLIP_HOME ?? path.join(REPO_ROOT, "tmp", "rebrand-cli-home"),
        },
        stdio: ["ignore", "pipe", "pipe"],
    });
}

test.describe("Claw Studio rebrand smoke", () => {
    test("CompanyExport README preview shows Claw Studio rebrand strings", async ({ page, request }) => {
        test.setTimeout(60_000);

        const companyName = `RebrandSmoke-${Date.now()}`;
        const createRes = await request.post("/api/companies", {
            data: { name: companyName },
        });
        expect(
            createRes.ok(),
            `create company failed: ${createRes.status()} ${await createRes.text()}`,
        ).toBe(true);
        const company = (await createRes.json()) as CreatedCompany;
        expect(company.issuePrefix, "issuePrefix returned by API").toBeTruthy();

        await page.goto(`/${company.issuePrefix}/company/export`);

        // The export preview defaults to README.md; wait for the file header to appear.
        const fileHeader = page.locator("div.font-mono", { hasText: "README.md" });
        await expect(fileHeader.first()).toBeVisible({ timeout: 30_000 });

        // Positive: rebranded "Getting Started" snippet and Claw Studio link.
        await expect(
            page.getByText("pnpm clawstudio company import", { exact: false }),
        ).toBeVisible({ timeout: 10_000 });
        await expect(
            page.getByRole("link", { name: "Claw Studio" }).first(),
        ).toBeVisible();

        // Negative: legacy CLI name must not leak into the export preview.
        await expect(
            page.getByText("pnpm paperclipai", { exact: false }),
        ).toHaveCount(0);
    });

    /**
     * 场景：创建公司接口拒绝空名（边界 / 失败路径）
     *   给定 Claw Studio 服务运行在本地受信模式
     *   当  调用方提交 name 为空字符串的创建公司请求
     *   那么 接口必须返回 400 校验错误，且响应体不暴露内部堆栈
     */
    test("创建公司接口拒绝空名 (boundary)", async ({ request }) => {
        const res = await request.post("/api/companies", {
            data: { name: "" },
        });
        expect(res.status(), "空 name 必须被 Zod 校验拦截").toBe(400);
        const body = (await res.json()) as { error?: string; stack?: unknown };
        expect(body.error).toBe("Validation error");
        expect(body.stack, "错误响应不得回传堆栈").toBeUndefined();
    });

    test("CLI: clawstudio env-lab up --help advertises Claw Studio instance id", () => {
        const stdout = runCli("env-lab up --help");
        expect(stdout).toContain("Claw Studio instance id");
        expect(stdout).not.toContain("Paperclip instance id");
    });

    test("CLI: clawstudio feedback report --help uses Claw Studio config copy", () => {
        const stdout = runCli("feedback report --help");
        expect(stdout).toContain("Path to Claw Studio config file");
        expect(stdout).toContain("Base URL for the Claw Studio API");
        expect(stdout).not.toContain("Path to Paperclip config file");
        expect(stdout).not.toContain("Base URL for the Paperclip API");
    });

    test("CLI: clawstudio feedback root --help lists report and export subcommands", () => {
        const stdout = runCli("feedback --help");
        // Subcommand existence is part of the public CLI surface — both must remain.
        expect(stdout).toMatch(/\breport\b/);
        expect(stdout).toMatch(/\bexport\b/);
        expect(stdout).toContain("feedback");
    });

    test("Static rebrand anchors: storybook acpx-local skill labels + InviteUxLab page", () => {
        const storyPath = path.join(
            REPO_ROOT,
            "ui/storybook/stories/acpx-local.stories.tsx",
        );
        const storySource = readFileSync(storyPath, "utf8");
        expect(storySource).toContain('"Required by Claw Studio"');
        expect(storySource).toContain('"Managed by Claw Studio"');
        expect(storySource).not.toContain('"Required by Paperclip"');
        expect(storySource).not.toContain('"Managed by Paperclip"');

        const invitePath = path.join(REPO_ROOT, "ui/src/pages/InviteUxLab.tsx");
        const inviteSource = readFileSync(invitePath, "utf8");
        expect(inviteSource).toContain("Sign in to Claw Studio");
        expect(inviteSource).toContain("Create your Claw Studio account");
        expect(inviteSource).not.toContain("Sign in to Paperclip");
        expect(inviteSource).not.toContain("Create your Paperclip account");
    });
});
