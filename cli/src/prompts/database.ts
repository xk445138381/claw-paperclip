import * as p from "@clack/prompts";
import type { DatabaseConfig } from "../config/schema.js";
import {
  resolveDefaultBackupDir,
  resolveDefaultEmbeddedPostgresDir,
  resolvePaperclipInstanceId,
} from "../config/home.js";

export async function promptDatabase(current?: DatabaseConfig): Promise<DatabaseConfig> {
  const instanceId = resolvePaperclipInstanceId();
  const defaultEmbeddedDir = resolveDefaultEmbeddedPostgresDir(instanceId);
  const defaultBackupDir = resolveDefaultBackupDir(instanceId);
  const base: DatabaseConfig = current ?? {
    mode: "embedded-postgres",
    embeddedPostgresDataDir: defaultEmbeddedDir,
    embeddedPostgresPort: 54329,
    backup: {
      enabled: true,
      intervalMinutes: 60,
      retentionDays: 30,
      dir: defaultBackupDir,
    },
  };

  const mode = await p.select({
    message: "数据库模式",
    options: [
      { value: "embedded-postgres" as const, label: "内置 PostgreSQL（本地自动管理）", hint: "推荐" },
      { value: "postgres" as const, label: "外部 PostgreSQL 服务器" },
    ],
    initialValue: base.mode,
  });

  if (p.isCancel(mode)) {
    p.cancel("安装已取消。");
    process.exit(0);
  }

  let connectionString: string | undefined = base.connectionString;
  let embeddedPostgresDataDir = base.embeddedPostgresDataDir || defaultEmbeddedDir;
  let embeddedPostgresPort = base.embeddedPostgresPort || 54329;

  if (mode === "postgres") {
    const value = await p.text({
      message: "PostgreSQL 连接串",
      defaultValue: base.connectionString ?? "",
      placeholder: "postgres://user:pass@localhost:5432/clawstudio",
      validate: (val) => {
        if (!val) return "PostgreSQL 模式下必须填写连接串";
        if (!val.startsWith("postgres")) return "必须以 postgres:// 或 postgresql:// 开头";
      },
    });

    if (p.isCancel(value)) {
      p.cancel("安装已取消。");
      process.exit(0);
    }

    connectionString = value;
  } else {
    const dataDir = await p.text({
      message: "内置 PostgreSQL 数据目录",
      defaultValue: base.embeddedPostgresDataDir || defaultEmbeddedDir,
      placeholder: defaultEmbeddedDir,
    });

    if (p.isCancel(dataDir)) {
      p.cancel("安装已取消。");
      process.exit(0);
    }

    embeddedPostgresDataDir = dataDir || defaultEmbeddedDir;

    const portValue = await p.text({
      message: "内置 PostgreSQL 端口",
      defaultValue: String(base.embeddedPostgresPort || 54329),
      placeholder: "54329",
      validate: (val) => {
        const n = Number(val);
        if (!Number.isInteger(n) || n < 1 || n > 65535) return "端口需为 1–65535 之间的整数";
      },
    });

    if (p.isCancel(portValue)) {
      p.cancel("安装已取消。");
      process.exit(0);
    }

    embeddedPostgresPort = Number(portValue || "54329");
    connectionString = undefined;
  }

  const backupEnabled = await p.confirm({
    message: "开启数据库自动备份？",
    initialValue: base.backup.enabled,
  });
  if (p.isCancel(backupEnabled)) {
    p.cancel("安装已取消。");
    process.exit(0);
  }

  const backupDirInput = await p.text({
    message: "备份目录",
    defaultValue: base.backup.dir || defaultBackupDir,
    placeholder: defaultBackupDir,
    validate: (val) => (!val || val.trim().length === 0 ? "备份目录不能为空" : undefined),
  });
  if (p.isCancel(backupDirInput)) {
    p.cancel("安装已取消。");
    process.exit(0);
  }

  const backupIntervalInput = await p.text({
    message: "备份间隔（分钟）",
    defaultValue: String(base.backup.intervalMinutes || 60),
    placeholder: "60",
    validate: (val) => {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 1) return "间隔需为正整数";
      if (n > 10080) return "间隔不能超过 10080 分钟（7 天）";
      return undefined;
    },
  });
  if (p.isCancel(backupIntervalInput)) {
    p.cancel("安装已取消。");
    process.exit(0);
  }

  const backupRetentionInput = await p.text({
    message: "备份保留（天）",
    defaultValue: String(base.backup.retentionDays || 30),
    placeholder: "30",
    validate: (val) => {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 1) return "保留天数需为正整数";
      if (n > 3650) return "保留天数不能超过 3650 天";
      return undefined;
    },
  });
  if (p.isCancel(backupRetentionInput)) {
    p.cancel("安装已取消。");
    process.exit(0);
  }

  return {
    mode,
    connectionString,
    embeddedPostgresDataDir,
    embeddedPostgresPort,
    backup: {
      enabled: backupEnabled,
      intervalMinutes: Number(backupIntervalInput || "60"),
      retentionDays: Number(backupRetentionInput || "30"),
      dir: backupDirInput || defaultBackupDir,
    },
  };
}
