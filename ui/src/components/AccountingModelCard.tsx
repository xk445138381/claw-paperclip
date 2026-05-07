import { Database, Gauge, ReceiptText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const SURFACES = [
  {
    title: "推理账本",
    description: "来自 cost_events 的请求级用量与已计费运行。",
    icon: Database,
    points: ["tokens 与计费金额", "提供商、计费方、模型", "区分订阅与超额用量"],
    tone: "from-sky-500/12 via-sky-500/6 to-transparent",
  },
  {
    title: "财务账本",
    description: "不属于单次提示词响应的账号级费用。",
    icon: ReceiptText,
    points: ["充值、退款、手续费", "Bedrock 预置或训练费用", "额度过期与调整"],
    tone: "from-amber-500/14 via-amber-500/6 to-transparent",
  },
  {
    title: "实时额度",
    description: "提供商或计费方可实时拦截流量的额度窗口。",
    icon: Gauge,
    points: ["提供商额度窗口", "计费方额度系统", "错误直接呈现"],
    tone: "from-emerald-500/14 via-emerald-500/6 to-transparent",
  },
] as const;

export function AccountingModelCard() {
  return (
    <Card className="relative overflow-hidden border-border/70">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(244,114,182,0.08),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.1),transparent_32%)]" />
      <CardHeader className="relative px-5 pt-5 pb-2">
        <CardTitle className="text-sm font-semibold uppercase tracking-[0.22em] text-muted-foreground">
          计费模型
        </CardTitle>
        <CardDescription className="max-w-2xl text-sm leading-6">
          Claw Studio 会将请求级推理用量与账号级财务事件分开记录。
          当计费方是 OpenRouter、Cloudflare、Bedrock 或其他中间层时，这能让提供商报表保持清晰可信。
        </CardDescription>
      </CardHeader>
      <CardContent className="relative grid gap-3 px-5 pb-5 md:grid-cols-3">
        {SURFACES.map((surface) => {
          const Icon = surface.icon;
          return (
            <div
              key={surface.title}
              className={`rounded-2xl border border-border/70 bg-gradient-to-br ${surface.tone} p-4 shadow-sm`}
            >
              <div className="mb-3 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/70 bg-background/80">
                  <Icon className="h-4 w-4 text-foreground" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{surface.title}</div>
                  <div className="text-xs text-muted-foreground">{surface.description}</div>
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-muted-foreground">
                {surface.points.map((point) => (
                  <div key={point}>{point}</div>
                ))}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
