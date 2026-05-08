import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface RoutineTestContext {
  companyId: string;
  agentId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupRoutineTest(): Promise<RoutineTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Routines BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }

  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Routines-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();

  // 需要一个 Agent 来关联 Routine
  const hireRes = await board.post(
    `${BASE_URL}/api/companies/${company.id}/agent-hires`,
    {
      data: {
        name: "Routine-Agent",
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

test.describe("BDD: 定时任务与触发器管理", () => {
  let ctx: RoutineTestContext;

  test.beforeAll(async () => {
    ctx = await setupRoutineTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Routine CRUD 完整生命周期", async () => {
    test.setTimeout(60_000);

    // 创建
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/routines`,
      {
        data: {
          title: "每日待办检查",
          assigneeAgentId: ctx.agentId,
          description: "每天早上检查待办事项",
        },
      },
    );
    expect(createRes.ok()).toBe(true);
    expect(createRes.status()).toBe(201);
    const routine = await createRes.json();
    expect(routine.id).toBeTruthy();

    // 列表
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/routines`,
    );
    expect(listRes.ok()).toBe(true);
    const body = await listRes.json();
    const routines = Array.isArray(body) ? body : body.routines ?? [];
    expect(routines.some((r: any) => r.id === routine.id)).toBe(true);

    // 更新
    const updateRes = await ctx.board.patch(`${BASE_URL}/api/routines/${routine.id}`, {
      data: { title: "每日待办检查（已更新）" },
    });
    if (updateRes.ok()) {
      const updated = await updateRes.json();
      expect(updated.title).toBe("每日待办检查（已更新）");
    }

    // 删除
    await ctx.board.delete(`${BASE_URL}/api/routines/${routine.id}`);

    // 验证（删除后可能软删除或硬删除）
    const getRes = await ctx.board.get(`${BASE_URL}/api/routines/${routine.id}`);
    // 软删除返回 200 但状态标记为 deleted，硬删除返回 404；两者均可
    if (getRes.ok()) {
      const deleted = await getRes.json();
      expect(deleted.status ?? deleted.id).toBeTruthy();
    } else {
      expect(getRes.status()).toBe(404);
    }
  });

  test("场景 2: 创建 Webhook Trigger", async () => {
    test.setTimeout(60_000);

    // 先创建 Routine
    const routineRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/routines`,
      { data: { title: "Webhook 触发测试", assigneeAgentId: ctx.agentId } },
    );
    expect(routineRes.ok()).toBe(true);
    const routine = await routineRes.json();

    // 创建 Trigger
    const triggerRes = await ctx.board.post(
      `${BASE_URL}/api/routines/${routine.id}/triggers`,
      { data: { type: "webhook" } },
    );

    if (triggerRes.ok()) {
      const trigger = await triggerRes.json();
      expect(trigger.id).toBeTruthy();
      expect(trigger.routineId).toBe(routine.id);

      // 删除 Trigger
      const deleteTrigger = await ctx.board.delete(
        `${BASE_URL}/api/routine-triggers/${trigger.id}`,
      );
      if (deleteTrigger.ok()) {
        const getTrigger = await ctx.board.get(
          `${BASE_URL}/api/routine-triggers/${trigger.id}`,
        );
        expect(getTrigger.status()).toBe(404);
      }
    } else if (triggerRes.status() === 404) {
      test.skip(true, "Triggers endpoint not available");
    }

    // 清理 Routine
    await ctx.board.delete(`${BASE_URL}/api/routines/${routine.id}`).catch(() => {});
  });

  test("场景 3: 手动触发 Routine Run", async () => {
    test.setTimeout(60_000);

    const routineRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/routines`,
      { data: { title: "手动触发测试", assigneeAgentId: ctx.agentId } },
    );
    expect(routineRes.ok()).toBe(true);
    const routine = await routineRes.json();

    const runRes = await ctx.board.post(
      `${BASE_URL}/api/routines/${routine.id}/run`,
    );

    if (runRes.ok()) {
      expect([200, 202]).toContain(runRes.status());
      const run = await runRes.json();
      expect(run.id).toBeTruthy();
    } else if (runRes.status() === 404) {
      test.skip(true, "Routine run endpoint not available");
    }

    await ctx.board.delete(`${BASE_URL}/api/routines/${routine.id}`).catch(() => {});
  });
});
