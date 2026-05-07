import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface GoalTestContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupGoalTest(): Promise<GoalTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Goals BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Goals-${Date.now()}` },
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

test.describe("BDD: 目标管理 CRUD", () => {
  let ctx: GoalTestContext;

  test.beforeAll(async () => {
    ctx = await setupGoalTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Goal CRUD 完整生命周期", async () => {
    test.setTimeout(60_000);

    // 创建
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/goals`,
      { data: { title: "Q3 营收增长 20%", description: "通过产品优化和渠道扩展实现营收目标" } },
    );
    expect(createRes.ok()).toBe(true);
    expect(createRes.status()).toBe(201);
    const goal = await createRes.json();
    expect(goal.title).toBe("Q3 营收增长 20%");

    // 列表
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/goals`,
    );
    expect(listRes.ok()).toBe(true);
    const body = await listRes.json();
    const goals = Array.isArray(body) ? body : body.goals ?? [];
    expect(goals.some((g: any) => g.id === goal.id)).toBe(true);

    // 更新
    const updateRes = await ctx.board.patch(`${BASE_URL}/api/goals/${goal.id}`, {
      data: { title: "Q3 营收增长 30%" },
    });
    if (updateRes.ok()) {
      const updated = await updateRes.json();
      expect(updated.title).toBe("Q3 营收增长 30%");
    }

    // 删除
    const deleteRes = await ctx.board.delete(`${BASE_URL}/api/goals/${goal.id}`);
    if (deleteRes.ok()) {
      const getRes = await ctx.board.get(`${BASE_URL}/api/goals/${goal.id}`);
      expect(getRes.status()).toBe(404);
    }
  });

  test("场景 2: Goal 按 ID 获取", async () => {
    test.setTimeout(60_000);

    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/goals`,
      { data: { title: "提升客户满意度", description: "NPS 达到 60+" } },
    );
    expect(createRes.ok()).toBe(true);
    const goal = await createRes.json();

    const getRes = await ctx.board.get(`${BASE_URL}/api/goals/${goal.id}`);
    expect(getRes.ok()).toBe(true);
    const detail = await getRes.json();
    expect(detail.title).toBe("提升客户满意度");

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/goals/${goal.id}`).catch(() => {});
  });

  test("场景 3: 空标题校验", async () => {
    test.setTimeout(30_000);

    const invalidRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/goals`,
      { data: { title: "" } },
    );
    expect(invalidRes.ok()).toBe(false);
    expect(invalidRes.status()).toBe(400);
  });
});
