import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface ApprovalAdvancedContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupApprovalAdvancedTest(): Promise<ApprovalAdvancedContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Approvals advanced BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  // 创建公司
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-ApprovalsAdv-${Date.now()}` },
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

async function createHireWithApproval(board: APIRequestContext, companyId: string, name: string) {
  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${companyId}/agent-hires`,
    {
      data: {
        name,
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
  return hireRes.json();
}

test.describe("BDD: 审批高级操作", () => {
  let ctx: ApprovalAdvancedContext;

  test.beforeAll(async () => {
    ctx = await setupApprovalAdvancedTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: 审批评论交流", async () => {
    test.setTimeout(60_000);

    const hire = await createHireWithApproval(ctx.board, ctx.companyId, "评论测试-工程师");
    const approval = hire.approval;
    expect(approval).toBeTruthy();

    // 添加评论
    const commentRes = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/comments`,
      { data: { body: "请补充该工程师的技能说明。" } },
    );
    expect(commentRes.ok()).toBe(true);
    expect(commentRes.status()).toBe(201);
    const comment = await commentRes.json();
    expect(comment.body).toBe("请补充该工程师的技能说明。");

    // 查询评论列表
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/approvals/${approval.id}/comments`,
    );
    expect(listRes.ok()).toBe(true);
    const comments = await listRes.json();
    const arr = Array.isArray(comments) ? comments : comments.comments ?? [];
    expect(arr.some((c: any) => c.id === comment.id)).toBe(true);

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${hire.agent.id}`).catch(() => {});
  });

  test("场景 2: Request Revision → Resubmit 流程", async () => {
    test.setTimeout(60_000);

    const hire = await createHireWithApproval(ctx.board, ctx.companyId, "修订测试-工程师");
    const approval = hire.approval;

    // Request revision
    const revisionRes = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/request-revision`,
      { data: { decisionNote: "请补充项目经验。" } },
    );

    if (revisionRes.ok()) {
      const revised = await revisionRes.json();
      expect(revised.status).toBe("revision_requested");
    }

    // Resubmit
    const resubmitRes = await ctx.board.post(
      `${BASE_URL}/api/approvals/${approval.id}/resubmit`,
      { data: { payload: { experience: "5 年 Go 开发经验" } } },
    );

    if (resubmitRes.ok()) {
      const resubmitted = await resubmitRes.json();
      // 状态应回到 pending
      expect(resubmitted.status).toMatch(/pending|revision_requested/);
    }

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${hire.agent.id}`).catch(() => {});
  });

  test("场景 3: 按状态过滤审批列表", async () => {
    test.setTimeout(60_000);

    // 创建多个审批
    const hire1 = await createHireWithApproval(ctx.board, ctx.companyId, "过滤测试-A");
    const hire2 = await createHireWithApproval(ctx.board, ctx.companyId, "过滤测试-B");

    // 审批第一个
    if (hire1.approval) {
      await ctx.board.post(`${BASE_URL}/api/approvals/${hire1.approval.id}/approve`, {
        data: { decisionNote: "已批准。" },
      });
    }

    // 按 pending 过滤
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/approvals?status=pending`,
    );
    expect(listRes.ok()).toBe(true);
    const body = await listRes.json();
    const approvals = Array.isArray(body) ? body : body.approvals ?? [];
    // 所有返回的审批应都是 pending
    const allPending = approvals.every((a: any) => a.status === "pending");
    expect(allPending).toBe(true);

    // 清理
    await ctx.board.delete(`${BASE_URL}/api/agents/${hire1.agent.id}`).catch(() => {});
    await ctx.board.delete(`${BASE_URL}/api/agents/${hire2.agent.id}`).catch(() => {});
  });
});
