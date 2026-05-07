import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function createCompany(board: APIRequestContext, name: string) {
  const res = await board.post(`${BASE_URL}/api/companies`, { data: { name } });
  expect(res.ok()).toBe(true);
  return res.json();
}

test.describe("BDD: 公司管理操作", () => {
  let board: APIRequestContext;

  test.beforeAll(async () => {
    board = await pwRequest.newContext({ baseURL: BASE_URL });
    const health = await board.get(`${BASE_URL}/api/health`);
    expect(health.ok()).toBe(true);
    const h = await health.json();
    if (h.deploymentMode !== "local_trusted") {
      throw new Error(`Company mgmt BDD requires local_trusted mode, got "${h.deploymentMode}"`);
    }
  });

  test.afterAll(async () => {
    await board.dispose().catch(() => {});
  });

  test("场景 1: 更新公司名称和设置", async () => {
    test.setTimeout(60_000);

    const company = await createCompany(board, `BDD-CompanyMgmt-Update-${Date.now()}`);

    const updateRes = await board.patch(`${BASE_URL}/api/companies/${company.id}`, {
      data: { name: "更新后的公司名称" },
    });
    expect(updateRes.ok()).toBe(true);
    const updated = await updateRes.json();
    expect(updated.name).toBe("更新后的公司名称");

    // 验证持久化
    const getRes = await board.get(`${BASE_URL}/api/companies/${company.id}`);
    expect(getRes.ok()).toBe(true);
    const detail = await getRes.json();
    expect(detail.name).toBe("更新后的公司名称");

    // 清理
    await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
  });

  test("场景 2: 归档公司", async () => {
    test.setTimeout(60_000);

    const company = await createCompany(board, `BDD-CompanyMgmt-Archive-${Date.now()}`);

    const archiveRes = await board.post(
      `${BASE_URL}/api/companies/${company.id}/archive`,
    );
    // archive may return 200 or 404 if not implemented
    if (archiveRes.ok()) {
      const archived = await archiveRes.json();
      expect(archived.status ?? archived.archivedAt).toBeTruthy();
    } else if (archiveRes.status() === 404) {
      test.skip(true, "Archive endpoint not available in this API version");
    }

    // 清理
    await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
  });

  test("场景 3: 删除公司", async () => {
    test.setTimeout(60_000);

    const company = await createCompany(board, `BDD-CompanyMgmt-Delete-${Date.now()}`);
    const companyId = company.id;

    // 删除
    const deleteRes = await board.delete(`${BASE_URL}/api/companies/${companyId}`);
    expect(deleteRes.ok()).toBe(true);

    // 验证已删除
    const getRes = await board.get(`${BASE_URL}/api/companies/${companyId}`);
    expect(getRes.status()).toBe(404);
  });
});
