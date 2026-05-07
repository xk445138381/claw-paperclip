export type HeartbeatIssueCommentOutcome = "not_applicable" | "satisfied" | "retry_queued" | "retry_exhausted";

export function shouldEvaluateRunLivenessContinuation(
  issueCommentOutcome: HeartbeatIssueCommentOutcome,
) {
  return issueCommentOutcome === "not_applicable" || issueCommentOutcome === "satisfied";
}