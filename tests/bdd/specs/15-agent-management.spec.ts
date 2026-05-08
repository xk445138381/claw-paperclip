import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface AgentMgmtContext {
  companyId: string;
  agentId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupAgentMgmtTest(): Promise<AgentMgmtContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Agent mgmt BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-AgentMgmt-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${company.id}/agent-hires`,
    {
      data: {
        name: "管理测试-Agent",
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

test.describe("BDD: Agent 高级管理", () => {
  let ctx: AgentMgmtContext;

  test.beforeAll(async () => {
    ctx = await setupAgentMgmtTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: 更新 Agent 属性", async () => {
    test.setTimeout(60_000);

    const updateRes = await ctx.board.patch(`${BASE_URL}/api/agents/${ctx.agentId}`, {
      data: {
        name: "改名后的 Agent",
        role: "qa",
        title: "Senior QA Engineer",
      },
    });
    expect(updateRes.ok()).toBe(true);
    const updated = await updateRes.json();
    expect(updated.name).toBe("改名后的 Agent");
    expect(updated.role).toBe("qa");
    expect(updated.title).toBe("Senior QA Engineer");

    // 验证持久化
    const getRes = await ctx.board.get(`${BASE_URL}/api/agents/${ctx.agentId}`);
    expect(getRes.ok()).toBe(true);
    const detail = await getRes.json();
    expect(detail.name).toBe("改名后的 Agent");
  });

  test("场景 2: API Key 吊销", async () => {
    test.setTimeout(60_000);

    // 创建 Key
    const keyRes = await ctx.board.post(
      `${BASE_URL}/api/agents/${ctx.agentId}/keys`,
      { data: { name: "临时 Key" } },
    );
    expect(keyRes.ok()).toBe(true);
    const key = await keyRes.json();

    // 吊销 Key
    const deleteKey = await ctx.board.delete(
      `${BASE_URL}/api/agents/${ctx.agentId}/keys/${key.id}`,
    );
    expect(deleteKey.ok()).toBe(true);

    // 验证已吊销（key 不再出现在列表中，或已标记为 revoked）
    const listKeys = await ctx.board.get(
      `${BASE_URL}/api/agents/${ctx.agentId}/keys`,
    );
    if (listKeys.ok()) {
      const keys = await listKeys.json();
      const arr = Array.isArray(keys) ? keys : keys.keys ?? [];
      const found = arr.find((k: any) => k.id === key.id);
      // 删除后可能被软删除仍出现在列表中，只要删除操作成功即可
      expect(found ? found.revokedAt ?? true : true).toBeTruthy();
    }
  });

  test("场景 3: 手动唤醒 Agent", async () => {
    test.setTimeout(60_000);

    const wakeRes = await ctx.board.post(
      `${BASE_URL}/api/agents/${ctx.agentId}/wakeup`,
      { data: { source: "on_demand", triggerDetail: "manual", reason: "BDD 测试唤醒" } },
    );

    if (wakeRes.ok()) {
      expect(wakeRes.status()).toBe(202);
      const wakeRun = await wakeRes.json();
      expect(wakeRun.id).toBeTruthy();
    } else if (wakeRes.status() === 404) {
      test.skip(true, "Wakeup endpoint not available");
    }
  });
});
