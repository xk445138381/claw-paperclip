import { Navigate, Outlet, useLocation } from "@/lib/router";
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { accessApi } from "@/api/access";
import { authApi } from "@/api/auth";
import { healthApi } from "@/api/health";
import { queryKeys } from "@/lib/queryKeys";
import { Button } from "@/components/ui/button";

function BootstrapPendingPage({
  hasActiveInvite = false,
  canClaim = false,
  onClaim,
  isClaimPending = false,
  claimError = null,
}: {
  hasActiveInvite?: boolean;
  canClaim?: boolean;
  onClaim?: () => void;
  isClaimPending?: boolean;
  claimError?: string | null;
}) {
  return (
    <div className="mx-auto max-w-xl py-10">
      <div className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-xl font-semibold">需要完成实例设置</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {canClaim
            ? "当前还没有实例管理员。你已登录，可以直接认领这个 Claw Studio 实例的首个管理员权限。"
            : hasActiveInvite
              ? "当前还没有实例管理员。引导邀请已生效，请到 Claw Studio 启动日志中查看首个管理员邀请链接，或运行以下命令重新生成："
              : "当前还没有实例管理员。在你的 Claw Studio 环境中运行以下命令以生成首个管理员邀请链接："}
        </p>
        {canClaim ? (
          <div className="mt-4 space-y-3">
            <Button onClick={onClaim} disabled={isClaimPending}>
              {isClaimPending ? "认领中..." : "认领首个实例管理员"}
            </Button>
            {claimError ? <p className="text-sm text-destructive">{claimError}</p> : null}
            <pre className="overflow-x-auto rounded-md border border-border bg-muted/30 p-3 text-xs">
              {`如果你更希望走邀请链路，也可以运行：pnpm clawstudio auth bootstrap-ceo`}
            </pre>
          </div>
        ) : (
          <pre className="mt-4 overflow-x-auto rounded-md border border-border bg-muted/30 p-3 text-xs">
            {`pnpm clawstudio auth bootstrap-ceo`}
          </pre>
        )}
      </div>
    </div>
  );
}

function NoBoardAccessPage() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <div className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-xl font-semibold">无公司访问权限</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          你已登录账号，但它在当前 Claw Studio 实例中还没有任何公司成员资格，也不是实例管理员。
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          请使用公司邀请链接加入，或使用已在该组织中的账号重新登录。
        </p>
      </div>
    </div>
  );
}

export function CloudAccessGate() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const healthQuery = useQuery({
    queryKey: queryKeys.health,
    queryFn: () => healthApi.get(),
    retry: false,
    refetchInterval: (query) => {
      const data = query.state.data as
        | { deploymentMode?: "local_trusted" | "authenticated"; bootstrapStatus?: "ready" | "bootstrap_pending" }
        | undefined;
      return data?.deploymentMode === "authenticated" && data.bootstrapStatus === "bootstrap_pending"
        ? 2000
        : false;
    },
    refetchIntervalInBackground: true,
  });

  const isAuthenticatedMode = healthQuery.data?.deploymentMode === "authenticated";
  const sessionQuery = useQuery({
    queryKey: queryKeys.auth.session,
    queryFn: () => authApi.getSession(),
    enabled: isAuthenticatedMode,
    retry: false,
  });

  const boardAccessQuery = useQuery({
    queryKey: queryKeys.access.currentBoardAccess,
    queryFn: () => accessApi.getCurrentBoardAccess(),
    enabled: isAuthenticatedMode && !!sessionQuery.data,
    retry: false,
  });

  const claimMutation = useMutation({
    mutationFn: () => accessApi.claimInitialInstanceAdmin(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.health });
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.session });
      await queryClient.invalidateQueries({ queryKey: queryKeys.access.currentBoardAccess });
      await queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });
    },
  });

  if (
    healthQuery.isLoading ||
    (isAuthenticatedMode && sessionQuery.isLoading) ||
    (isAuthenticatedMode && !!sessionQuery.data && boardAccessQuery.isLoading)
  ) {
    return <div className="mx-auto max-w-xl py-10 text-sm text-muted-foreground">加载中...</div>;
  }

  if (healthQuery.error || boardAccessQuery.error) {
    return (
      <div className="mx-auto max-w-xl py-10 text-sm text-destructive">
        {healthQuery.error instanceof Error
          ? healthQuery.error.message
          : boardAccessQuery.error instanceof Error
            ? boardAccessQuery.error.message
            : "应用状态加载失败"}
      </div>
    );
  }

  if (isAuthenticatedMode && !sessionQuery.data) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }

  if (isAuthenticatedMode && healthQuery.data?.bootstrapStatus === "bootstrap_pending") {
    return (
      <BootstrapPendingPage
        hasActiveInvite={healthQuery.data.bootstrapInviteActive}
        canClaim={Boolean(sessionQuery.data)}
        onClaim={() => claimMutation.mutate()}
        isClaimPending={claimMutation.isPending}
        claimError={claimMutation.error instanceof Error ? claimMutation.error.message : null}
      />
    );
  }

  if (
    isAuthenticatedMode &&
    sessionQuery.data &&
    !boardAccessQuery.data?.isInstanceAdmin &&
    (boardAccessQuery.data?.companyIds.length ?? 0) === 0
  ) {
    return <NoBoardAccessPage />;
  }

  return <Outlet />;
}
