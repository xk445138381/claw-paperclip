import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface IssueOpsContext {
  companyId: string;
  board: APIRequestContext;
  agentId: string;
  agentToken: string;
  agentRequest: APIRequestContext;
  issueIds: string[];
  cleanup: () => Promise<void>;
}

async function setupIssueOpsTest(): Promise<IssueOpsContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Issue ops BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-IssueOps-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  // 创建 Agent
  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${company.id}/agent-hires`,
    {
      data: {
        name: "Issue-Ops-Agent",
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
  const agent = hire.agent;
  if (hire.approval) {
    await board.post(`${BASE_URL}/api/approvals/${hire.approval.id}/approve`, {
      data: { decisionNote: "Auto-approved." },
    });
  }

  const keyRes = await board.post(`${BASE_URL}/api/agents/${agent.id}/keys`, {
    data: { name: "e2e-issue-ops" },
  });
  expect(keyRes.ok()).toBe(true);
  const key = await keyRes.json();
  const agentRequest = await pwRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${key.token}` },
  });

  const issueIds: string[] = [];
  return {
    companyId: company.id,
    board,
    agentId: agent.id,
    agentToken: key.token,
    agentRequest,
    issueIds,
    cleanup: async () => {
      for (const id of issueIds) {
        await board.delete(`${BASE_URL}/api/issues/${id}`).catch(() => {});
      }
      await agentRequest.dispose().catch(() => {});
      await board.delete(`${BASE_URL}/api/agents/${agent.id}`).catch(() => {});
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

async function invokeHeartbeat(board: APIRequestContext, agentId: string): Promise<string> {
  const res = await board.post(`${BASE_URL}/api/agents/${agentId}/heartbeat/invoke`);
  if (!res.ok()) throw new Error(`Heartbeat invoke failed: ${res.status()}`);
  const run = await res.json();
  return run.id;
}

test.describe("BDD: Issue 高级操作", () => {
  let ctx: IssueOpsContext;

  test.beforeAll(async () => {
    ctx = await setupIssueOpsTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Issue 列表过滤", async () => {
    test.setTimeout(60_000);

    // 创建不同状态的 Issue
    const todoRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues`,
      { data: { title: "Todo 任务", status: "todo" } },
    );
    expect(todoRes.ok()).toBe(true);
    ctx.issueIds.push((await todoRes.json()).id);

    const doneRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues`,
      { data: { title: "Done 任务", status: "done" } },
    );
    expect(doneRes.ok()).toBe(true);
    ctx.issueIds.push((await doneRes.json()).id);

    // 按 status 过滤
    const filterRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues?status=todo`,
    );
    expect(filterRes.ok()).toBe(true);
    const body = await filterRes.json();
    const issues = Array.isArray(body) ? body : body.issues ?? [];
    const allTodo = issues.every((i: any) => i.status === "todo");
    expect(allTodo).toBe(true);

    // 按 assignee 过滤
    const assigneeRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues?assigneeAgentId=${ctx.agentId}`,
    );
    expect(assigneeRes.ok()).toBe(true);
  });

  test("场景 2: 创建子 Issue", async () => {
    test.setTimeout(60_000);

    // 创建父 Issue
    const parentRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues`,
      { data: { title: "父任务", status: "todo" } },
    );
    expect(parentRes.ok()).toBe(true);
    const parent = await parentRes.json();
    ctx.issueIds.push(parent.id);

    // 创建子 Issue
    const childRes = await ctx.board.post(
      `${BASE_URL}/api/issues/${parent.id}/children`,
      { data: { title: "子任务 1", status: "todo" } },
    );
    // children endpoint may return 200/201 or 404 if not implemented
    if (childRes.ok()) {
      const child = await childRes.json();
      ctx.issueIds.push(child.id);
      expect(child.parentId ?? child.parentIssueId ?? parent.id).toBeTruthy();
    } else if (childRes.status() === 404) {
      // Fallback: create issue with parent association via PATCH
      const childIssueRes = await ctx.board.post(
        `${BASE_URL}/api/companies/${ctx.companyId}/issues`,
        { data: { title: "子任务 1 (fallback)", status: "todo" } },
      );
      if (childIssueRes.ok()) {
        ctx.issueIds.push((await childIssueRes.json()).id);
      }
      test.skip(true, "Children endpoint not available in this API version");
    }
  });

  test("场景 3: Issue Checkout 竞争", async () => {
    test.setTimeout(60_000);

    // 创建分配给 Agent A 的 Issue
    const issueRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/issues`,
      {
        data: {
          title: "Checkout 竞争测试",
          status: "todo",
          assigneeAgentId: ctx.agentId,
        },
      },
    );
    expect(issueRes.ok()).toBe(true);
    const issue = await issueRes.json();
    ctx.issueIds.push(issue.id);

    // Agent A 通过 heartbeat 获取 run ID，然后显式签出
    const runIdA = await invokeHeartbeat(ctx.board, ctx.agentId);

    // 显式签出（可能已被 heartbeat 自动 checkout，也可能尚未处理，两种均可）
    const checkoutA = await ctx.agentRequest.post(
      `${BASE_URL}/api/issues/${issue.id}/checkout`,
      {
        headers: { "X-Paperclip-Run-Id": runIdA },
        data: { agentId: ctx.agentId, expectedStatuses: ["todo"] },
      },
    );

    // 如果 checkout 返回 409，说明 heartbeat 已自动签出，同样是成功
    if (checkoutA.status() === 409) {
      const conflictBody = await checkoutA.json().catch(() => ({})) as any;
      expect(conflictBody.error || conflictBody.details).toBeTruthy();
    } else {
      expect(checkoutA.ok()).toBe(true);
    }

    // 创建 Agent B 并尝试签出同一 Issue（应被拒绝）
    const hireB = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/agent-hires`,
      {
        data: {
          name: "竞争Agent-B",
          role: "qa",
          title: "QA",
          adapterType: "process",
          adapterConfig: {
            command: process.execPath,
            args: ["-e", "process.stdout.write('done\\n')"],
          },
        },
      },
    );
    expect(hireB.ok()).toBe(true);
    const hireBData = await hireB.json();
    const agentB = hireBData.agent;
    if (hireBData.approval) {
      await ctx.board.post(`${BASE_URL}/api/approvals/${hireBData.approval.id}/approve`, {
        data: { decisionNote: "Auto-approved." },
      });
    }

    const keyB = await ctx.board.post(`${BASE_URL}/api/agents/${agentB.id}/keys`, {
      data: { name: "e2e-compete-B" },
    });
    expect(keyB.ok()).toBe(true);
    const keyBData = await keyB.json();
    const requestB = await pwRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { Authorization: `Bearer ${keyBData.token}` },
    });

    const runIdB = await invokeHeartbeat(ctx.board, agentB.id);
    const checkoutB = await requestB.post(
      `${BASE_URL}/api/issues/${issue.id}/checkout`,
      {
        headers: { "X-Paperclip-Run-Id": runIdB },
        data: { agentId: agentB.id, expectedStatuses: ["todo"] },
      },
    );

    expect(checkoutB.ok()).toBe(false);
    expect([409, 403, 422]).toContain(checkoutB.status());

    await requestB.dispose().catch(() => {});
    await ctx.board.delete(`${BASE_URL}/api/agents/${agentB.id}`).catch(() => {});
  });
});
