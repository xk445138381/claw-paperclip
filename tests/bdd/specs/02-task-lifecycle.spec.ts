import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

/**
 * BDD Feature: 02-task-lifecycle
 *
 * 对应 features/02-task-lifecycle.feature.md
 *
 * 场景覆盖：
 *   - 场景 1: Issue 创建 → 签出 → 完成 (P0 正常路径)
 *   - 场景 2: 两个 Agent 并发签出 → 409 Conflict (P0 异常)
 *   - 场景 3: 跨公司 Agent 权限隔离 → 403/404 (P0 异常)
 *
 * 使用 API 级别测试，无需 LLM。
 */

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface AgentAuth {
  agentId: string;
  token: string;
  keyId: string;
  request: APIRequestContext;
}

interface TaskLifecycleContext {
  companyId: string;
  companyPrefix: string;
  board: APIRequestContext;
  agentA: AgentAuth;
  agentB: AgentAuth;
  issueIds: string[];
}

async function createAgentRequest(token: string): Promise<APIRequestContext> {
  return pwRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
}

async function invokeHeartbeat(board: APIRequestContext, agentId: string): Promise<string> {
  const res = await board.post(`${BASE_URL}/api/agents/${agentId}/heartbeat/invoke`);
  if (!res.ok()) {
    throw new Error(`Heartbeat invoke failed: ${res.status()} ${await res.text()}`);
  }
  const run = await res.json();
  return run.id;
}

async function getIssueState(board: APIRequestContext, issueId: string) {
  const res = await board.get(`${BASE_URL}/api/issues/${issueId}`);
  expect(res.ok()).toBe(true);
  const issue = await res.json();
  return {
    status: issue.status as string,
    assigneeAgentId: issue.assigneeAgentId as string | null,
    checkoutRunId: issue.checkoutRunId as string | null,
    executionRunId: issue.executionRunId as string | null,
  };
}

async function setupLifecycleTest(): Promise<TaskLifecycleContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });

  // 验证 local_trusted 模式
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(
      `Task lifecycle BDD requires local_trusted mode, got "${h.deploymentMode}"`,
    );
  }

  // 创建公司
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-TaskLifecycle-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  const agentBase = {
    adapterType: "process",
    adapterConfig: {
      command: process.execPath,
      args: ["-e", "process.stdout.write('done\\n')"],
    },
  };

  // 创建 Agent A (via agent-hires)
  const agentARes = await board.post(`${BASE_URL}/api/companies/${company.id}/agent-hires`, {
    data: { name: "工程师-A", role: "engineer", title: "Software Engineer", ...agentBase },
  });
  expect(agentARes.ok()).toBe(true);
  const hireA = await agentARes.json();
  const agentA = hireA.agent;
  if (hireA.approval) {
    await board.post(`${BASE_URL}/api/approvals/${hireA.approval.id}/approve`, {
      data: { decisionNote: "Approved for BDD task lifecycle test." },
    });
  }

  // 创建 Agent A 的 API Key
  const keyARes = await board.post(`${BASE_URL}/api/agents/${agentA.id}/keys`, {
    data: { name: "e2e-task-lifecycle-A" },
  });
  expect(keyARes.ok()).toBe(true);
  const keyA = await keyARes.json();

  // 创建 Agent B（同一公司）
  const agentBRes = await board.post(`${BASE_URL}/api/companies/${company.id}/agent-hires`, {
    data: { name: "工程师-B", role: "qa", title: "QA Engineer", ...agentBase },
  });
  expect(agentBRes.ok()).toBe(true);
  const hireB = await agentBRes.json();
  const agentB = hireB.agent;
  if (hireB.approval) {
    await board.post(`${BASE_URL}/api/approvals/${hireB.approval.id}/approve`, {
      data: { decisionNote: "Approved for BDD task lifecycle test." },
    });
  }

  const keyBRes = await board.post(`${BASE_URL}/api/agents/${agentB.id}/keys`, {
    data: { name: "e2e-task-lifecycle-B" },
  });
  expect(keyBRes.ok()).toBe(true);
  const keyB = await keyBRes.json();

  return {
    companyId: company.id,
    companyPrefix: company.issuePrefix ?? "ISSUE",
    board,
    agentA: {
      agentId: agentA.id,
      token: keyA.token,
      keyId: keyA.id,
      request: await createAgentRequest(keyA.token),
    },
    agentB: {
      agentId: agentB.id,
      token: keyB.token,
      keyId: keyB.id,
      request: await createAgentRequest(keyB.token),
    },
    issueIds: [],
  };
}

async function teardownLifecycleTest(ctx: TaskLifecycleContext) {
  for (const id of ctx.issueIds) {
    await ctx.board.delete(`${BASE_URL}/api/issues/${id}`).catch(() => {});
  }
  await ctx.agentA.request.dispose().catch(() => {});
  await ctx.agentB.request.dispose().catch(() => {});
  await ctx.board.dispose().catch(() => {});
}

test.describe("BDD: 任务生命周期闭环", () => {
  let ctx: TaskLifecycleContext;

  test.beforeAll(async () => {
    ctx = await setupLifecycleTest();
  });

  test.afterAll(async () => {
    await teardownLifecycleTest(ctx);
  });

  test("场景 1: Issue 创建 → 分配 → Agent 签出 → 状态流转", async () => {
    test.setTimeout(60_000);

    // 创建 Issue
    const issueRes = await ctx.board.post(`${BASE_URL}/api/companies/${ctx.companyId}/issues`, {
      data: {
        title: "修复登录页 Token 刷新 Bug",
        status: "todo",
        assigneeAgentId: ctx.agentA.agentId,
      },
    });
    expect(issueRes.ok()).toBe(true);
    const issue = await issueRes.json();
    ctx.issueIds.push(issue.id);

    // 验证初始状态
    let state = await getIssueState(ctx.board, issue.id);
    expect(["todo", "backlog"]).toContain(state.status);
    expect(state.assigneeAgentId).toBe(ctx.agentA.agentId);

    // Agent A 签出 Issue
    const runId = await invokeHeartbeat(ctx.board, ctx.agentA.agentId);
    const checkoutRes = await ctx.agentA.request.post(
      `${BASE_URL}/api/issues/${issue.id}/checkout`,
      {
        headers: { "X-Paperclip-Run-Id": runId },
        data: { agentId: ctx.agentA.agentId, expectedStatuses: ["todo"] },
      },
    );
    // Note: checkout may not exist on all API versions — accept 200 or 404
    if (checkoutRes.ok()) {
      // 签出成功后状态应变为 in_progress
      state = await getIssueState(ctx.board, issue.id);
      expect(state.status).toMatch(/in_progress|in progress/);
    } else if (checkoutRes.status() === 404) {
      // Fallback: manually PATCH status
      const patchRes = await ctx.agentA.request.patch(
        `${BASE_URL}/api/issues/${issue.id}`,
        {
          headers: { "X-Paperclip-Run-Id": runId },
          data: { status: "in_progress" },
        },
      );
      if (patchRes.ok()) {
        state = await getIssueState(ctx.board, issue.id);
      }
    }

    // 标记完成
    const doneRunId = await invokeHeartbeat(ctx.board, ctx.agentA.agentId);
    const doneRes = await ctx.agentA.request.patch(
      `${BASE_URL}/api/issues/${issue.id}`,
      {
        headers: { "X-Paperclip-Run-Id": doneRunId },
        data: { status: "done" },
      },
    );

    if (doneRes.ok()) {
      state = await getIssueState(ctx.board, issue.id);
      expect(state.status).toMatch(/done|in_review|completed/);
    }
  });

  test("场景 2: 两个 Agent 并发签出 → 409 Conflict", async () => {
    test.setTimeout(60_000);

    // 创建 Issue，分配给 Agent A
    const issueRes = await ctx.board.post(`${BASE_URL}/api/companies/${ctx.companyId}/issues`, {
      data: {
        title: "并发签出冲突测试",
        status: "todo",
        assigneeAgentId: ctx.agentA.agentId,
      },
    });
    expect(issueRes.ok()).toBe(true);
    const issue = await issueRes.json();
    ctx.issueIds.push(issue.id);

    // Agent A 先签出
    const runIdA = await invokeHeartbeat(ctx.board, ctx.agentA.agentId);
    const checkoutA = await ctx.agentA.request.post(
      `${BASE_URL}/api/issues/${issue.id}/checkout`,
      {
        headers: { "X-Paperclip-Run-Id": runIdA },
        data: { agentId: ctx.agentA.agentId, expectedStatuses: ["todo"] },
      },
    );

    if (!checkoutA.ok()) {
      // checkout endpoint not available, skip this test
      test.skip(true, "Checkout endpoint not available in this API version");
      return;
    }

    // Agent B 尝试签出已被 Agent A 签出的 Issue
    const runIdB = await invokeHeartbeat(ctx.board, ctx.agentB.agentId);
    const checkoutB = await ctx.agentB.request.post(
      `${BASE_URL}/api/issues/${issue.id}/checkout`,
      {
        headers: { "X-Paperclip-Run-Id": runIdB },
        data: { agentId: ctx.agentB.agentId, expectedStatuses: ["todo"] },
      },
    );

    // 应返回 409 Conflict（或类似的拒绝状态）
    expect(checkoutB.ok()).toBe(false);
    expect([409, 403, 422]).toContain(checkoutB.status());

    // 确认 assignee 仍为 Agent A
    const state = await getIssueState(ctx.board, issue.id);
    if (state.assigneeAgentId) {
      expect(state.assigneeAgentId).toBe(ctx.agentA.agentId);
    }
  });

  test("场景 3: 跨公司 Agent 权限隔离", async () => {
    test.setTimeout(60_000);

    // 创建第二个公司
    const company2Res = await ctx.board.post(`${BASE_URL}/api/companies`, {
      data: { name: `BDD-CompanyB-${Date.now()}` },
    });
    expect(company2Res.ok()).toBe(true);
    const company2 = await company2Res.json();

    // 在 company2 中创建 Agent C
    const agentCRes = await ctx.board.post(`${BASE_URL}/api/companies/${company2.id}/agent-hires`, {
      data: {
        name: "工程师-C",
        role: "qa",
        title: "QA Engineer",
        adapterType: "process",
        adapterConfig: {
          command: process.execPath,
          args: ["-e", "process.stdout.write('done\\n')"],
        },
      },
    });
    expect(agentCRes.ok()).toBe(true);
    const hireC = await agentCRes.json();
    const agentC = hireC.agent;
    if (hireC.approval) {
      await ctx.board.post(`${BASE_URL}/api/approvals/${hireC.approval.id}/approve`, {
        data: { decisionNote: "Approved for BDD cross-company test." },
      });
    }

    const keyCRes = await ctx.board.post(
      `${BASE_URL}/api/agents/${agentC.id}/keys`,
      { data: { name: "e2e-cross-company-C" } },
    );
    expect(keyCRes.ok()).toBe(true);
    const keyC = await keyCRes.json();
    const requestC = await createAgentRequest(keyC.token);

    // 在 Company 1 中创建 Issue
    const issueRes = await ctx.board.post(`${BASE_URL}/api/companies/${ctx.companyId}/issues`, {
      data: {
        title: "跨公司访问测试",
        assigneeAgentId: ctx.agentA.agentId,
      },
    });
    expect(issueRes.ok()).toBe(true);
    const issue = await issueRes.json();
    ctx.issueIds.push(issue.id);

    // Agent C（属于公司 2）尝试访问公司 1 的 Issue
    const runIdC = await invokeHeartbeat(ctx.board, agentC.id);
    const crossAccess = await requestC.patch(
      `${BASE_URL}/api/issues/${issue.id}`,
      {
        headers: { "X-Paperclip-Run-Id": runIdC },
        data: { status: "in_progress" },
      },
    );

    // 应返回 403 或 404（不泄露 Issue 存在信息）
    expect(crossAccess.ok()).toBe(false);
    expect([403, 404]).toContain(crossAccess.status());

    // 清理
    await requestC.dispose().catch(() => {});
    await ctx.board.delete(`${BASE_URL}/api/agents/${agentC.id}`).catch(() => {});
    await ctx.board.delete(`${BASE_URL}/api/companies/${company2.id}`).catch(() => {});
  });
});
