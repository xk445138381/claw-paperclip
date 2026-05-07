import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface ProjectTestContext {
  companyId: string;
  board: APIRequestContext;
  projectIds: string[];
  cleanup: () => Promise<void>;
}

async function setupProjectTest(): Promise<ProjectTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Projects BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Projects-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();
  const projectIds: string[] = [];
  return {
    companyId: company.id,
    board,
    projectIds,
    cleanup: async () => {
      for (const id of projectIds) {
        await board.delete(`${BASE_URL}/api/projects/${id}`).catch(() => {});
      }
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: 项目管理 CRUD", () => {
  let ctx: ProjectTestContext;

  test.beforeAll(async () => {
    ctx = await setupProjectTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: 创建 → 列表 → 获取项目", async () => {
    test.setTimeout(60_000);

    // 创建项目
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/projects`,
      { data: { name: "核心产品开发", description: "主产品线迭代" } },
    );
    expect(createRes.ok()).toBe(true);
    expect(createRes.status()).toBe(201);
    const project = await createRes.json();
    expect(project.name).toBe("核心产品开发");
    expect(project.description).toBe("主产品线迭代");
    ctx.projectIds.push(project.id);

    // 列表
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/projects`,
    );
    expect(listRes.ok()).toBe(true);
    const projects = await listRes.json();
    const found = Array.isArray(projects)
      ? projects.find((p: any) => p.id === project.id)
      : projects.projects?.find((p: any) => p.id === project.id);
    expect(found).toBeTruthy();

    // 按 ID 获取
    const getRes = await ctx.board.get(`${BASE_URL}/api/projects/${project.id}`);
    expect(getRes.ok()).toBe(true);
    const detail = await getRes.json();
    expect(detail.id).toBe(project.id);
  });

  test("场景 2: 更新项目信息", async () => {
    test.setTimeout(60_000);

    // 创建
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/projects`,
      { data: { name: "旧名称", description: "旧描述" } },
    );
    expect(createRes.ok()).toBe(true);
    const project = await createRes.json();
    ctx.projectIds.push(project.id);

    // 更新
    const updateRes = await ctx.board.patch(`${BASE_URL}/api/projects/${project.id}`, {
      data: { name: "新名称", description: "新描述" },
    });
    expect(updateRes.ok()).toBe(true);
    const updated = await updateRes.json();
    expect(updated.name).toBe("新名称");
    expect(updated.description).toBe("新描述");

    // 验证持久化
    const getRes = await ctx.board.get(`${BASE_URL}/api/projects/${project.id}`);
    expect(getRes.ok()).toBe(true);
    const detail = await getRes.json();
    expect(detail.name).toBe("新名称");
  });

  test("场景 3: 删除项目", async () => {
    test.setTimeout(60_000);

    // 创建
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/projects`,
      { data: { name: "待删除项目" } },
    );
    expect(createRes.ok()).toBe(true);
    const project = await createRes.json();

    // 删除
    const deleteRes = await ctx.board.delete(`${BASE_URL}/api/projects/${project.id}`);
    expect(deleteRes.ok()).toBe(true);

    // 验证已删除
    const getRes = await ctx.board.get(`${BASE_URL}/api/projects/${project.id}`);
    expect(getRes.status()).toBe(404);
  });
});
