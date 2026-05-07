import { cn } from "../lib/utils";
import { statusBadge, statusBadgeDefault } from "../lib/status-colors";

const statusLabels: Record<string, string> = {
  active: "活跃",
  achieved: "已达成",
  approved: "已批准",
  archived: "已归档",
  backlog: "积压",
  blocked: "阻塞",
  cancelled: "已取消",
  completed: "已完成",
  done: "已完成",
  error: "异常",
  failed: "失败",
  idle: "空闲",
  in_progress: "进行中",
  in_review: "评审中",
  paused: "已暂停",
  pending: "待处理",
  pending_approval: "待审批",
  planned: "已计划",
  rejected: "已拒绝",
  running: "运行中",
  succeeded: "已成功",
  terminated: "已终止",
  todo: "待办",
};

function statusLabel(status: string) {
  return statusLabels[status] ?? status.replace(/_/g, " ");
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shrink-0",
        statusBadge[status] ?? statusBadgeDefault
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
