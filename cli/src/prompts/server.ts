import * as p from "@clack/prompts";
import { isLoopbackHost, type BindMode } from "@clawstudio/shared";
import type { AuthConfig, ServerConfig } from "../config/schema.js";
import { parseHostnameCsv } from "../config/hostnames.js";
import { buildCustomServerConfig, buildPresetServerConfig, inferConfiguredBind } from "../config/server-bind.js";

const TAILNET_BIND_WARNING =
  "本次安装未检测到 Tailscale 地址。配置会先保持 loopback，直到 Tailscale 可用或设置了 PAPERCLIP_TAILNET_BIND_HOST。";

function cancelled(): never {
  p.cancel("安装已取消。");
  process.exit(0);
}

export async function promptServer(opts?: {
  currentServer?: Partial<ServerConfig>;
  currentAuth?: Partial<AuthConfig>;
}): Promise<{ server: ServerConfig; auth: AuthConfig }> {
  const currentServer = opts?.currentServer;
  const currentAuth = opts?.currentAuth;
  const currentBind = inferConfiguredBind(currentServer);

  const bindSelection = await p.select({
    message: "访问范围",
    options: [
      {
        value: "loopback" as const,
        label: "本机信任访问",
        hint: "首次运行推荐：仅 localhost，无需登录",
      },
      {
        value: "lan" as const,
        label: "私有网络",
        hint: "绑定到广义内网，适合 LAN/VPN 访问",
      },
      {
        value: "tailnet" as const,
        label: "Tailnet",
        hint: "使用本机 Tailscale 地址进行私有网络鉴权访问",
      },
      {
        value: "custom" as const,
        label: "自定义",
        hint: "手动选择鉴权模式、曝露范围与 bind 主机",
      },
    ],
    initialValue: currentBind,
  });

  if (p.isCancel(bindSelection)) cancelled();
  const bind = bindSelection as BindMode;

  const portStr = await p.text({
    message: "服务器端口",
    defaultValue: String(currentServer?.port ?? 3100),
    placeholder: "3100",
    validate: (val) => {
      const n = Number(val);
      if (isNaN(n) || n < 1 || n > 65535 || !Number.isInteger(n)) {
        return "需为 1–65535 之间的整数";
      }
    },
  });

  if (p.isCancel(portStr)) cancelled();
  const port = Number(portStr) || 3100;
  const serveUi = currentServer?.serveUi ?? true;

  if (bind === "loopback") {
    return buildPresetServerConfig("loopback", {
      port,
      allowedHostnames: [],
      serveUi,
    });
  }

  if (bind === "lan" || bind === "tailnet") {
    const allowedHostnamesInput = await p.text({
      message: "允许的私有主机名（逗号分隔，可选）",
      defaultValue: (currentServer?.allowedHostnames ?? []).join(", "),
      placeholder:
        bind === "tailnet"
          ? "your-machine.tailnet.ts.net"
          : "my-host, host.docker.internal",
      validate: (val) => {
        try {
          parseHostnameCsv(val);
          return;
        } catch (err) {
          return err instanceof Error ? err.message : "主机名列表格式有误";
        }
      },
    });

    if (p.isCancel(allowedHostnamesInput)) cancelled();

    const preset = buildPresetServerConfig(bind, {
      port,
      allowedHostnames: parseHostnameCsv(allowedHostnamesInput),
      serveUi,
    });
    if (bind === "tailnet" && isLoopbackHost(preset.server.host)) {
      p.log.warn(TAILNET_BIND_WARNING);
    }
    return preset;
  }

  const deploymentModeSelection = await p.select({
    message: "鉴权模式",
    options: [
      {
        value: "local_trusted",
        label: "本地信任",
        hint: "无需登录；仅限仅 loopback 或同等可信访问场景",
      },
      {
        value: "authenticated",
        label: "需要鉴权",
        hint: "必须登录；支持私有网络与公网部署",
      },
    ],
    initialValue: currentServer?.deploymentMode ?? "authenticated",
  });

  if (p.isCancel(deploymentModeSelection)) cancelled();
  const deploymentMode = deploymentModeSelection as ServerConfig["deploymentMode"];

  let exposure: ServerConfig["exposure"] = "private";
  if (deploymentMode === "authenticated") {
    const exposureSelection = await p.select({
      message: "曝露范围",
      options: [
        {
          value: "private",
          label: "私有网络",
          hint: "仅私有网络访问，自动推导访问地址",
        },
        {
          value: "public",
          label: "公共互联网",
          hint: "外网可访问，必须明确公网 URL",
        },
      ],
      initialValue: currentServer?.exposure ?? "private",
    });
    if (p.isCancel(exposureSelection)) cancelled();
    exposure = exposureSelection as ServerConfig["exposure"];
  }

  const defaultHost =
    currentServer?.customBindHost ??
    currentServer?.host ??
    (deploymentMode === "local_trusted" ? "127.0.0.1" : "0.0.0.0");
  const host = await p.text({
    message: "Bind 主机",
    defaultValue: defaultHost,
    placeholder: defaultHost,
    validate: (val) => {
      if (!val.trim()) return "主机不能为空";
      if (deploymentMode === "local_trusted" && !isLoopbackHost(val.trim())) {
        return "本地信任模式需使用 loopback 主机（如 127.0.0.1）";
      }
    },
  });

  if (p.isCancel(host)) cancelled();

  let allowedHostnames: string[] = [];
  if (deploymentMode === "authenticated" && exposure === "private") {
    const allowedHostnamesInput = await p.text({
      message: "允许的私有主机名（逗号分隔，可选）",
      defaultValue: (currentServer?.allowedHostnames ?? []).join(", "),
      placeholder: "my-host, your-host.tailnet.ts.net",
      validate: (val) => {
        try {
          parseHostnameCsv(val);
          return;
        } catch (err) {
          return err instanceof Error ? err.message : "主机名列表格式有误";
        }
      },
    });

    if (p.isCancel(allowedHostnamesInput)) cancelled();
    allowedHostnames = parseHostnameCsv(allowedHostnamesInput);
  }

  let publicBaseUrl: string | undefined;
  if (deploymentMode === "authenticated" && exposure === "public") {
    const urlInput = await p.text({
      message: "公网 Base URL",
      defaultValue: currentAuth?.publicBaseUrl ?? "",
      placeholder: "https://clawstudio.example.com",
      validate: (val) => {
        const candidate = val.trim();
        if (!candidate) return "公网曝露下必须填写公网 Base URL";
        try {
          const url = new URL(candidate);
          if (url.protocol !== "http:" && url.protocol !== "https:") {
            return "URL 需以 http:// 或 https:// 开头";
          }
          return;
        } catch {
          return "请输入合法的 URL";
        }
      },
    });
    if (p.isCancel(urlInput)) cancelled();
    publicBaseUrl = urlInput.trim().replace(/\/+$/, "");
  }

  return buildCustomServerConfig({
    deploymentMode,
    exposure,
    host: host.trim(),
    port,
    allowedHostnames,
    serveUi,
    publicBaseUrl,
  });
}
