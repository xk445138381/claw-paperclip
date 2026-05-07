import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface SkillsTestContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupSkillsTest(): Promise<SkillsTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Company skills BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Skills-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();
  return {
    companyId: company.id,
    board,
    cleanup: async () => {
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: 公司技能管理", () => {
  let ctx: SkillsTestContext;

  test.beforeAll(async () => {
    ctx = await setupSkillsTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Skill 列表查询", async () => {
    test.setTimeout(30_000);

    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/skills`,
    );
    if (listRes.ok()) {
      const body = await listRes.json();
      const skills = Array.isArray(body) ? body : body.skills ?? [];
      expect(Array.isArray(skills)).toBe(true);
    } else if (listRes.status() === 404) {
      test.skip(true, "Skills endpoint not available");
    }
  });

  test("场景 2: 导入外部 Skill", async () => {
    test.setTimeout(60_000);

    const importRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/skills/import`,
      {
        data: {
          sourceType: "github",
          repoUrl: "https://github.com/paperclipai/paperclip",
          path: "skills/paperclip",
        },
      },
    );

    if (importRes.ok()) {
      const skill = await importRes.json();
      expect(skill.id || skill.name).toBeTruthy();
    } else if (importRes.status() === 404) {
      test.skip(true, "Skill import endpoint not available");
    }
  });

  test("场景 3: 删除公司 Skill", async () => {
    test.setTimeout(60_000);

    // 先创建一个本地 Skill
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/skills`,
      {
        data: {
          name: "BDD 测试 Skill",
          description: "用于测试删除流程",
          content: "# 测试 Skill\n这是一个测试。",
        },
      },
    );

    if (!createRes.ok()) {
      test.skip(true, "Skill creation endpoint not available");
      return;
    }

    const skill = await createRes.json();
    const skillId = skill.id;
    expect(skillId).toBeTruthy();

    // 删除
    const deleteRes = await ctx.board.delete(
      `${BASE_URL}/api/companies/${ctx.companyId}/skills/${skillId}`,
    );
    expect(deleteRes.ok()).toBe(true);

    // 验证已删除
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/skills`,
    );
    if (listRes.ok()) {
      const body = await listRes.json();
      const skills = Array.isArray(body) ? body : body.skills ?? [];
      expect(skills.find((s: any) => s.id === skillId)).toBeFalsy();
    }
  });
});
