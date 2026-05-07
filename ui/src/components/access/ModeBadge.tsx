import type { DeploymentExposure, DeploymentMode } from "@clawstudio/shared";
import { Badge } from "@/components/ui/badge";

export function ModeBadge({
  deploymentMode,
  deploymentExposure,
}: {
  deploymentMode?: DeploymentMode;
  deploymentExposure?: DeploymentExposure;
}) {
  if (!deploymentMode) return null;

  const label =
    deploymentMode === "local_trusted"
      ? "本地受信"
      : `认证模式：${deploymentExposure === "public" ? "公开" : "私有"}`;

  return <Badge variant="outline">{label}</Badge>;
}
