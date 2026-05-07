import { describe, expect, it } from "vitest";
import { shouldEvaluateRunLivenessContinuation } from "../services/heartbeat-issue-comments.js";

describe("shouldEvaluateRunLivenessContinuation", () => {
  it("skips liveness continuation when issue-comment policy already queued or exhausted a comment retry", () => {
    expect(shouldEvaluateRunLivenessContinuation("not_applicable")).toBe(true);
    expect(shouldEvaluateRunLivenessContinuation("satisfied")).toBe(true);
    expect(shouldEvaluateRunLivenessContinuation("retry_queued")).toBe(false);
    expect(shouldEvaluateRunLivenessContinuation("retry_exhausted")).toBe(false);
  });
});