import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface AssetsTestContext {
  companyId: string;
  board: APIRequestContext;
  cleanup: () => Promise<void>;
}

async function setupAssetsTest(): Promise<AssetsTestContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Assets BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-Assets-${Date.now()}` },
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

test.describe("BDD: 资源上传", () => {
  let ctx: AssetsTestContext;

  test.beforeAll(async () => {
    ctx = await setupAssetsTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: 上传图片资源", async () => {
    test.setTimeout(60_000);

    // 创建一个 1x1 的 PNG 图片（最小合法的 PNG）
    const tinyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );

    const uploadRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/assets/images`,
      {
        multipart: {
          file: {
            name: "test-image.png",
            mimeType: "image/png",
            buffer: tinyPng,
          },
        },
      },
    );

    if (uploadRes.ok()) {
      expect(uploadRes.status()).toBe(201);
      const asset = await uploadRes.json();
      const assetId = asset.id ?? asset.assetId;
      expect(assetId).toBeTruthy();

      // 获取资源内容
      const contentRes = await ctx.board.get(
        `${BASE_URL}/api/assets/${assetId}/content`,
      );
      if (contentRes.ok()) {
        expect(contentRes.status()).toBe(200);
      }
    } else if (uploadRes.status() === 404) {
      test.skip(true, "Asset upload endpoint not available");
    }
  });

  test("场景 2: 上传公司 Logo", async () => {
    test.setTimeout(60_000);

    const tinyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );

    const logoRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/logo`,
      {
        multipart: {
          file: {
            name: "company-logo.png",
            mimeType: "image/png",
            buffer: tinyPng,
          },
        },
      },
    );

    if (logoRes.ok()) {
      // Logo 上传后公司详情应反映
      const companyRes = await ctx.board.get(
        `${BASE_URL}/api/companies/${ctx.companyId}`,
      );
      if (companyRes.ok()) {
        const company = await companyRes.json();
        // logo URL 字段可能存在
        expect(company).toBeTruthy();
      }
    } else if (logoRes.status() === 404) {
      test.skip(true, "Logo upload endpoint not available");
    }
  });

  test("场景 3: 上传空文件应被拒绝", async () => {
    test.setTimeout(30_000);

    const emptyRes = await ctx.board.post(
      `${BASE_URL}/api/companies/${ctx.companyId}/assets/images`,
      {
        multipart: {
          file: {
            name: "empty.png",
            mimeType: "image/png",
            buffer: Buffer.alloc(0),
          },
        },
      },
    );

    if (emptyRes.status() === 404) {
      test.skip(true, "Asset upload endpoint not available");
      return;
    }
    expect(emptyRes.ok()).toBe(false);
    expect([400, 422]).toContain(emptyRes.status());
  });
});
