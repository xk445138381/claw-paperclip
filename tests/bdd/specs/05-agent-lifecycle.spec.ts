import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

/**
 * BDD Feature: 05-agent-lifecycle
 *
 * 对应 features/05-agent-lifecycle.feature.md
 *
 * 场景覆盖：
 *   - 场景 1: Agent pause → resume 循环 (P0 正常路径)
 *   - 场景 2: Agent terminate 终止 (P0 正常路径)
 *   - 场景 3: 对已终止 Agent 操作应被拒绝 (P0 异常)
 *
 * 使用 API 级别测试。需要 local_trusted 模式。
 */

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface AgentLifecycleContext {
  companyId: string;
  board: APIRequestContext;
  agentId: string;
  cleanup: () => Promise<void>;
}

async function createApprovedAgent(board: APIRequestContext, companyId: string) {
  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${companyId}/agent-hires`,
    {
      data: {
        name: `生命周期测试-${Date.now()}`,
        role: "engineer",
        title: "Software Engineer",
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

  // 如有审批，自动批准
  if (hire.approval) {
    const approveRes = await board.post(
      `${BASE_URL}/api/approvals/${hire.approval.id}/approve`,
      { data: { decisionNote: "Auto-approved for BDD lifecycle test." } },
    );
    expect(approveRes.ok()).toBe(true);
  }

  return hire.agent;
}

async function setupLifecycleTest(): Promise<AgentLifecycleContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });

  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Agent lifecycle BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-AgentLifecycle-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  const agent = await createApprovedAgent(board, company.id);

  return {
    companyId: company.id,
    board,
    agentId: agent.id,
    cleanup: async () => {
      await board.delete(`${BASE_URL}/api/agents/${agent.id}`).catch(() => {});
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: Agent 生命周期管理", () => {
  let ctx: AgentLifecycleContext;

  test.beforeAll(async () => {
    ctx = await setupLifecycleTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Agent pause → resume 循环", async () => {
    test.setTimeout(60_000);

    // 确认 Agent 已激活
    const agentBefore = await ctx.board.get(`${BASE_URL}/api/agents/${ctx.agentId}`);
    expect(agentBefore.ok()).toBe(true);
    const before = await agentBefore.json();
    expect(before.status).toMatch(/idle|active/);

    // 暂停 Agent
    const pauseRes = await ctx.board.post(`${BASE_URL}/api/agents/${ctx.agentId}/pause`);
    expect(pauseRes.ok()).toBe(true);
    const paused = await pauseRes.json();
    expect(paused.status).toBe("paused");

    // 恢复 Agent
    const resumeRes = await ctx.board.post(`${BASE_URL}/api/agents/${ctx.agentId}/resume`);
    expect(resumeRes.ok()).toBe(true);
    const resumed = await resumeRes.json();
    expect(resumed.status).toMatch(/idle|active/);
  });

  test("场景 2: Agent terminate 终止", async () => {
    test.setTimeout(60_000);

    // 终止 Agent
    const termRes = await ctx.board.post(`${BASE_URL}/api/agents/${ctx.agentId}/terminate`);
    expect(termRes.ok()).toBe(true);
    const terminated = await termRes.json();
    expect(terminated.status).toBe("terminated");

    // 确认状态持久化
    const agentAfter = await ctx.board.get(`${BASE_URL}/api/agents/${ctx.agentId}`);
    expect(agentAfter.ok()).toBe(true);
    const after = await agentAfter.json();
    expect(after.status).toBe("terminated");
  });

  test("场景 3: 对已终止 Agent 操作应被拒绝", async () => {
    test.setTimeout(60_000);

    // 确认 Agent 已终止（场景 2 执行的）
    const agentCheck = await ctx.board.get(`${BASE_URL}/api/agents/${ctx.agentId}`);
    expect(agentCheck.ok()).toBe(true);
    const check = await agentCheck.json();

    if (check.status !== "terminated") {
      // 先终止
      await ctx.board.post(`${BASE_URL}/api/agents/${ctx.agentId}/terminate`);
    }

    // 尝试 pause 已终止的 Agent
    const pauseRes = await ctx.board.post(`${BASE_URL}/api/agents/${ctx.agentId}/pause`);
    expect(pauseRes.ok()).toBe(false);
    expect([400, 409, 422]).toContain(pauseRes.status());
  });
});
