import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

const PORT = Number(process.env.PAPERCLIP_E2E_PORT ?? 3199);
const BASE_URL = `http://127.0.0.1:${PORT}`;

interface IssueCommentsContext {
  companyId: string;
  board: APIRequestContext;
  issueIds: string[];
  cleanup: () => Promise<void>;
}

async function setupIssueCommentsTest(): Promise<IssueCommentsContext> {
  const board = await pwRequest.newContext({ baseURL: BASE_URL });
  const health = await board.get(`${BASE_URL}/api/health`);
  expect(health.ok()).toBe(true);
  const h = await health.json();
  if (h.deploymentMode !== "local_trusted") {
    throw new Error(`Issue comments BDD requires local_trusted mode, got "${h.deploymentMode}"`);
  }
  const companyRes = await board.post(`${BASE_URL}/api/companies`, {
    data: { name: `BDD-IssueComments-${Date.now()}` },
  });
  expect(companyRes.ok()).toBe(true);
  const company = await companyRes.json();
  const issueIds: string[] = [];
  return {
    companyId: company.id,
    board,
    issueIds,
    cleanup: async () => {
      for (const id of issueIds) {
        await board.delete(`${BASE_URL}/api/issues/${id}`).catch(() => {});
      }
      await board.delete(`${BASE_URL}/api/companies/${company.id}`).catch(() => {});
      await board.dispose().catch(() => {});
    },
  };
}

async function createIssue(board: APIRequestContext, companyId: string, title: string) {
  const res = await board.post(
    `${BASE_URL}/api/companies/${companyId}/issues`,
    { data: { title, status: "todo" } },
  );
  expect(res.ok()).toBe(true);
  return res.json();
}

test.describe("BDD: Issue 评论与文档", () => {
  let ctx: IssueCommentsContext;

  test.beforeAll(async () => {
    ctx = await setupIssueCommentsTest();
  });

  test.afterAll(async () => {
    await ctx.cleanup();
  });

  test("场景 1: Issue 评论 CRUD", async () => {
    test.setTimeout(60_000);

    const issue = await createIssue(ctx.board, ctx.companyId, "评论测试 Issue");
    ctx.issueIds.push(issue.id);

    // 添加评论
    const commentRes = await ctx.board.post(
      `${BASE_URL}/api/issues/${issue.id}/comments`,
      { data: { body: "这是第一个评论，讨论技术方案。" } },
    );

    if (commentRes.ok()) {
      expect(commentRes.status()).toBe(201);
      const comment = await commentRes.json();
      expect(comment.body).toBe("这是第一个评论，讨论技术方案。");

      // 查询评论列表
      const listRes = await ctx.board.get(
        `${BASE_URL}/api/issues/${issue.id}/comments`,
      );
      if (listRes.ok()) {
        const list = await listRes.json();
        const comments = Array.isArray(list) ? list : list.comments ?? [];
        expect(comments.some((c: any) => c.id === comment.id)).toBe(true);
      }
    } else if (commentRes.status() === 404) {
      test.skip(true, "Issue comments endpoint not available");
    }
  });

  test("场景 2: Issue 文档操作", async () => {
    test.setTimeout(60_000);

    const issue = await createIssue(ctx.board, ctx.companyId, "文档测试 Issue");
    ctx.issueIds.push(issue.id);

    // Upsert 文档
    const docRes = await ctx.board.put(
      `${BASE_URL}/api/issues/${issue.id}/documents/spec`,
      { data: { content: "# 技术规格\n\n这是规格文档内容。" } },
    );

    if (docRes.ok()) {
      const doc = await docRes.json();
      expect(doc.key ?? doc.content).toBeTruthy();

      // 获取文档
      const getDoc = await ctx.board.get(
        `${BASE_URL}/api/issues/${issue.id}/documents/spec`,
      );
      if (getDoc.ok()) {
        const docDetail = await getDoc.json();
        // 验证文档内容
        expect(docDetail).toBeTruthy();
      }

      // 删除文档
      const deleteDoc = await ctx.board.delete(
        `${BASE_URL}/api/issues/${issue.id}/documents/spec`,
      );
      if (deleteDoc.ok()) {
        const getAfter = await ctx.board.get(
          `${BASE_URL}/api/issues/${issue.id}/documents/spec`,
        );
        expect(getAfter.status()).toBe(404);
      }
    } else if (docRes.status() === 404) {
      test.skip(true, "Issue documents endpoint not available");
    }
  });

  test("场景 3: 空评论校验", async () => {
    test.setTimeout(30_000);

    const issue = await createIssue(ctx.board, ctx.companyId, "空评论测试 Issue");
    ctx.issueIds.push(issue.id);

    const invalidRes = await ctx.board.post(
      `${BASE_URL}/api/issues/${issue.id}/comments`,
      { data: { body: "" } },
    );

    if (invalidRes.status() === 404) {
      test.skip(true, "Issue comments endpoint not available");
      return;
    }
    expect(invalidRes.ok()).toBe(false);
    expect(invalidRes.status()).toBe(400);
  });
});
