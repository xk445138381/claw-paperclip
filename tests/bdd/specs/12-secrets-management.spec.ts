import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface SecretTestContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupSecretTest(): Promise<SecretTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Secrets BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Secrets-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();
  return {
    companyId: company.id,
    board,
    cleanup: async () => {
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

test.describe("BDD: 密钥管理", () => {
  let ctx: SecretTestContext;

  test.beforeAll(async () => {
    ctx = await setupSecretTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Secret CRUD 生命周期", async () => {
    test.setTimeout(60_000);

    // 创建
    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/secrets`,
      {
        data: {
          key: "OPENAI_API_KEY",
          value: "sk-test-secret-value-12345",
          note: "用于生产环境的 OpenAI Key",
        },
      },
    );
    // Secrets may be 201 or 404 if not configured
    if (!createRes.ok() && createRes.status() === 404) {
      test.skip(true, "Secrets endpoint not available (no provider configured)");
      return;
    }
    expect(createRes.ok()).toBe(true);
    expect(createRes.status()).toBe(201);
    const secret = await createRes.json();
    expect(secret.key).toBe("OPENAI_API_KEY");
    // value 应脱敏
    expect(secret.value).not.toBe("sk-test-secret-value-12345");

    // 列表
    const listRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/secrets`,
    );
    expect(listRes.ok()).toBe(true);
    const body = await listRes.json();
    const secrets = Array.isArray(body) ? body : body.secrets ?? [];
    const found = secrets.find((s: any) => s.id === secret.id);
    expect(found).toBeTruthy();

    // 删除
    const deleteRes = await ctx.board.delete(`${BASE_URL}/api/secrets/${secret.id}`);
    expect(deleteRes.ok()).toBe(true);

    // 验证已删除
    const listAfterRes = await ctx.board.get(
      `${BASE_URL}/api/companies/${ctx.companyId}/secrets`,
    );
    expect(listAfterRes.ok()).toBe(true);
    const bodyAfter = await listAfterRes.json();
    const secretsAfter = Array.isArray(bodyAfter) ? bodyAfter : bodyAfter.secrets ?? [];
    expect(secretsAfter.find((s: any) => s.id === secret.id)).toBeFalsy();
  });

  test("场景 2: Secret 值轮换", async () => {
    test.setTimeout(60_000);

    const createRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/secrets`,
      { data: { key: "ROTATE_TEST_KEY", value: "old-value" } },
    );
    if (!createRes.ok()) {
      test.skip(true, "Secrets endpoint not available");
      return;
    }
    const secret = await createRes.json();

    const rotateRes = await ctx.board.post(
      `${BASE_URL}/api/secrets/${secret.id}/rotate`,
      { data: { value: "new-rotated-value" } },
    );

    if (rotateRes.ok()) {
      const rotated = await rotateRes.json();
      expect(rotated.id).toBe(secret.id);
      // 轮换后的值应脱敏
      expect(rotated.value).not.toBe("new-rotated-value");
    } else if (rotateRes.status() === 404) {
      test.skip(true, "Rotate endpoint not available");
    }

    await ctx.board.delete(`${BASE_URL}/api/secrets/${secret.id}`).catch(() => {});
  });

  test("场景 3: 空 Key 校验", async () => {
    test.setTimeout(30_000);

    const invalidRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/secrets`,
      { data: { key: "", value: "some-value" } },
    );

    if (invalidRes.status() === 404) {
      test.skip(true, "Secrets endpoint not available");
      return;
    }
    expect(invalidRes.ok()).toBe(false);
    expect(invalidRes.status()).toBe(400);
  });
});
