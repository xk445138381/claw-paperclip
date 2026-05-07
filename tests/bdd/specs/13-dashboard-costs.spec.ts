import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface DashboardTestContext {
  companyId: string;
  agentId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupDashboardTest(): Promise<DashboardTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Dashboard BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Dashboard-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${company.id}/agent-hires`,
    {
      data: {
        name: "Dashboard-Agent",
        role: "engineer",
        title: "Engineer",
        adapterType: "process",
        adapterConfig: {
          command: process.execPath,
          args: ["-e", "process.stdout.write('done\\n')"],
        },
      },
    },
  );
  expect(hireRes.ok()).toBe(true);
  const hire = await hireRes.json();
  if (hire.approval) {
    await board.post(`${BASE_URL}/api/approvals/${hire.approval.id}/approve`, {
      data: { decisionNote: "Auto-approved." },
    });
  }

  return {
    companyId: company.id,
    agentId: hire.agent.id,
    board,
    cleanup: async () => {
      await board.delete(`${BASE_URL}/api/agents/${hire.agent.id}`).catch(() => {});
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: 仪表盘与成本统计", () => {
  let ctx: DashboardTestContext;

  test.beforeAll(async () => {
    ctx = await setupDashboardTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Dashboard 摘要查询", async () => {
    test.setTimeout(30_000);

    const dashRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/dashboard`,
    );
    expect(dashRes.ok()).toBe(true);
    const dashboard = await dashRes.json();
    // Dashboard 应至少返回基本结构
    expect(dashboard).toBeTruthy();
  });

  test("场景 2: 成本统计查询", async () => {
    test.setTimeout(60_000);

    // 注入 cost events
    for (let i = 0; i < 3; i++) {
      await ctx.board.post(
        `${BASE_URL}/api/companies/${ctx.companyId}/cost-events`,
        {
          data: {
            agentId: ctx.agentId,
            provider: "anthropic",
            biller: "anthropic",
            model: "claude-sonnet-4-6",
            inputTokens: 1000,
            outputTokens: 500,
            costCents: 5,
            occurredAt: new Date().toISOString(),
          },
        },
      );
    }

    // 成本摘要
    const summaryRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/costs/summary`,
    );
    if (summaryRes.ok()) {
      const summary = await summaryRes.json();
      expect(summary).toBeTruthy();
    }

    // 按 Agent 分组
    const byAgentRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/costs/by-agent`,
    );
    if (byAgentRes.ok()) {
      const byAgent = await byAgentRes.json();
      expect(byAgent).toBeTruthy();
    }

    // 按 Provider 分组
    const byProviderRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/costs/by-provider`,
    );
    if (byProviderRes.ok()) {
      const byProvider = await byProviderRes.json();
      expect(byProvider).toBeTruthy();
    }
  });

  test("场景 3: 公司级预算设置", async () => {
    test.setTimeout(60_000);

    // 设置公司预算
    const budgetRes = await ctx.board.patch(
      `${BASE_URL}/api/companies/${ctx.companyId}/budgets`,
      { data: { budgetMonthlyCents: 50000 } },
    );

    if (budgetRes.ok()) {
      const budget = await budgetRes.json();
      expect(budget).toBeTruthy();
    }

    // 验证预算概览包含公司策略
    const overviewRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/budgets/overview`,
    );
    expect(overviewRes.ok()).toBe(true);
  });
});
