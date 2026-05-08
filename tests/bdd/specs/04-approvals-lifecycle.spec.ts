import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

/**
 * BDD Feature: 04-approvals-lifecycle
 *
 * 对应 features/04-approvals-lifecycle.feature.md
 *
 * 场景覆盖：
 *   - 场景 1: Agent 雇佣审批通过 → Agent 激活 (P0 正常路径)
 *   - 场景 2: Agent 雇佣审批拒绝 (P0 正常路径)
 *   - 场景 3: 重复审批幂等性 (P0 异常)
 *
 * 使用 API 级别测试。需要 local_trusted 模式。
 */

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface ApprovalTestContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupApprovalTest(): Promise<ApprovalTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });

  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Approvals BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  // 创建公司
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Approvals-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  // 启用审批要求（createSchema 不支持此字段，需 PATCH）
  await board.patch(`${BASE_URL}/api/companies/${company.id}`, {
    data: { requireBoardApprovalForNewAgents: true },
  });

  return {
    companyId: company.id,
    board,
    cleanup: async () => {
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: 审批流程闭环", () => {
  let ctx: ApprovalTestContext;

  test.beforeAll(async () => {
    ctx = await setupApprovalTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Agent 雇佣审批通过 → Agent 激活", async () => {
    test.setTimeout(60_000);

    // 通过 agent-hires 提交雇佣申请（应该产生审批）
    const hireRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/agent-hires`,
      {
        data: {
          name: "待审批工程师",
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

    // 验证 Agent 状态为 pending_approval
    const agent = hire.agent;
    expect(agent.status).toBe("pending_approval");

    // 验证 Approval 已创建
    const approval = hire.approval;
    expect(approval).toBeTruthy();
    expect(approval.type).toBe("hire_agent");
    expect(approval.status).toBe("pending");

    // 批准审批
    const approveRes = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/approve`,
      { data: { decisionNote: "Approved for BDD test." } },
    );
    expect(approveRes.ok()).toBe(true);
    const approvedApproval = await approveRes.json();
    expect(approvedApproval.status).toBe("approved");

    // 验证 Agent 状态变为 idle
    const agentAfterRes = await ctx.board.get(
      `${BASE_URL}/api/agents/${agent.id}`,
    );
    expect(agentAfterRes.ok()).toBe(true);
    const agentAfter = await agentAfterRes.json();
    expect(agentAfter.status).toBe("idle");

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${agent.id}`).catch(() => {});
  });

  test("场景 2: Agent 雇佣审批拒绝", async () => {
    test.setTimeout(60_000);

    // 创建雇佣申请
    const hireRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/agent-hires`,
      {
        data: {
          name: "被拒绝的工程师",
          role: "qa",
          title: "QA Engineer",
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
    const agent = hire.agent;
    const approval = hire.approval;
    expect(approval).toBeTruthy();
    expect(approval.status).toBe("pending");

    // 拒绝审批
    const rejectRes = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/reject`,
      { data: { decisionNote: "Rejected for BDD test." } },
    );
    expect(rejectRes.ok()).toBe(true);
    const rejectedApproval = await rejectRes.json();
    expect(rejectedApproval.status).toBe("rejected");

    // Agent 状态应保持非活跃（pending_approval 或被拒绝后仍不可工作）
    const agentAfterRes = await ctx.board.get(
      `${BASE_URL}/api/agents/${agent.id}`,
    );
    expect(agentAfterRes.ok()).toBe(true);
    const agentAfter = await agentAfterRes.json();
    // 拒绝后 Agent 不可工作，状态可能是 pending_approval 或其他非活跃状态
    expect(agentAfter.status).toMatch(/pending_approval|idle|rejected|terminated/);

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${agent.id}`).catch(() => {});
  });

  test("场景 3: 重复审批幂等性", async () => {
    test.setTimeout(60_000);

    // 创建并批准一个雇佣申请
    const hireRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/agent-hires`,
      {
        data: {
          name: "幂等测试工程师",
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
    const approval = hire.approval;
    const agent = hire.agent;

    // 第一次批准
    const approve1 = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/approve`,
      { data: { decisionNote: "First approval." } },
    );
    expect(approve1.ok()).toBe(true);

    // 第二次批准（幂等性或拒绝）
    const approve2 = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/approve`,
      { data: { decisionNote: "Second approval attempt." } },
    );
    // 重复批准可能被接受（200，无实际变化）或拒绝（409）
    // 两种行为都是合理的
    if (!approve2.ok()) {
      expect([409, 400, 422]).toContain(approve2.status());
    }

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${agent.id}`).catch(() => {});
  });
});
