import { execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const releaseSmokeScriptPath = path.join(repoRoot, "scripts", "release-smoke-local.sh");
const tempRoots = new Set<string>();

function writeExecutable(filePath: string, contents: string) {
    writeFileSync(filePath, contents, { encoding: "utf8", mode: 0o755 });
}

afterEach(() => {
    for (const tempRoot of tempRoots) {
        rmSync(tempRoot, { recursive: true, force: true });
    }
    tempRoots.clear();
});

describe("release-smoke local fallback script", () => {
    async function runReleaseSmokeScript(options: {
        hostPort?: string;
        busyPorts?: string[];
        fallbackPort?: string;
    } = {}) {
        const tempRoot = mkdtempSync(path.join(os.tmpdir(), "paperclip-release-smoke-script-"));
        tempRoots.add(tempRoot);

        const binDir = path.join(tempRoot, "bin");
        mkdirSync(binDir, { recursive: true });

        const pnpmLogPath = path.join(tempRoot, "pnpm.log");
        const nodeLogPath = path.join(tempRoot, "node.log");
        const npxLogPath = path.join(tempRoot, "npx.log");

        writeExecutable(
            path.join(binDir, "docker"),
            `#!/usr/bin/env bash
set -euo pipefail

if [[ "\${1-}" == "info" ]]; then
  exit 1
fi

exit 0
`,
        );

        writeExecutable(
            path.join(binDir, "pnpm"),
            `#!/usr/bin/env bash
set -euo pipefail

printf 'CMD:%s\n' "$*" >> "$STUB_PNPM_LOG"
printf 'ENV HOST=%s PORT=%s PUBLIC=%s\n' "\${HOST-}" "\${PORT-}" "\${PAPERCLIP_PUBLIC_URL-}" >> "$STUB_PNPM_LOG"

if [[ "\${1-}" == "clawstudio" && "\${2-}" == "onboard" ]]; then
  while :; do
    sleep 60
  done
fi

exit 0
`,
        );

        writeExecutable(
            path.join(binDir, "node"),
            `#!/usr/bin/env bash
set -euo pipefail

script_contents="$(cat)"
{
  printf '%s\n' '---SCRIPT---'
  printf '%s\n' "$script_contents"
  printf 'REQUESTED_PORT=%s BASE_URL=%s AUTH_COOKIE=%s\n' "\${REQUESTED_PORT-}" "\${BASE_URL-}" "\${AUTH_COOKIE-}"
} >> "$STUB_NODE_LOG"

if [[ "$script_contents" == *"release-smoke-port-probe"* ]]; then
  requested_port="\${REQUESTED_PORT-}"
  fallback_port="\${STUB_FALLBACK_PORT:-4546}"
  busy_csv="\${STUB_BUSY_PORTS-}"
  if [[ -n "$requested_port" && -n "$busy_csv" ]]; then
    IFS=',' read -r -a busy_ports <<< "$busy_csv"
    for busy_port in "\${busy_ports[@]}"; do
      if [[ "$requested_port" == "$busy_port" ]]; then
        printf '%s' "$fallback_port"
        exit 0
      fi
    done
  fi
  printf '%s' "\${requested_port:-$fallback_port}"
  exit 0
fi

if [[ "$script_contents" == *"/api/auth/sign-up/email"* ]]; then
  printf 'session=stub-cookie'
fi

exit 0
`,
        );

        writeExecutable(
            path.join(binDir, "npx"),
            `#!/usr/bin/env bash
set -euo pipefail

printf 'CMD:%s\n' "$*" >> "$STUB_NPX_LOG"
printf 'ENV BASE=%s EMAIL=%s PASSWORD=%s\n' "\${PAPERCLIP_RELEASE_SMOKE_BASE_URL-}" "\${PAPERCLIP_RELEASE_SMOKE_EMAIL-}" "\${PAPERCLIP_RELEASE_SMOKE_PASSWORD-}" >> "$STUB_NPX_LOG"

exit 0
`,
        );

        const env = {
            PATH: `${binDir}:${process.env.PATH ?? ""}`,
            HOME: process.env.HOME ?? tempRoot,
            TMPDIR: process.env.TMPDIR ?? os.tmpdir(),
            TERM: process.env.TERM ?? "xterm",
            LANG: process.env.LANG ?? "en_US.UTF-8",
            STUB_PNPM_LOG: pnpmLogPath,
            STUB_NODE_LOG: nodeLogPath,
            STUB_NPX_LOG: npxLogPath,
            ...(options.hostPort ? { HOST_PORT: options.hostPort } : {}),
            STUB_BUSY_PORTS: (options.busyPorts ?? []).join(","),
            STUB_FALLBACK_PORT: options.fallbackPort ?? "4546",
            SMOKE_ADMIN_EMAIL: "smoke@example.com",
            SMOKE_ADMIN_PASSWORD: "super-secret-password",
        };

        const result = await execFileAsync(
            "/bin/bash",
            [releaseSmokeScriptPath, "--headed"],
            {
                cwd: repoRoot,
                env,
            },
        );

        return {
            stdout: result.stdout,
            stderr: result.stderr,
            pnpmLog: readFileSync(pnpmLogPath, "utf8"),
            nodeLog: readFileSync(nodeLogPath, "utf8"),
            npxLog: readFileSync(npxLogPath, "utf8"),
        };
    }

    it("uses onboard as the only long-running process and claims the first admin directly", async () => {
        const { stdout, stderr, pnpmLog, nodeLog, npxLog } = await runReleaseSmokeScript({
            hostPort: "4545",
        });

        expect(`${stdout}${stderr}`).toContain("docker daemon unavailable; falling back to local authenticated smoke instance");
        expect(pnpmLog).toContain("CMD:clawstudio onboard --yes --bind lan --data-dir");
        expect(pnpmLog).not.toContain("clawstudio run");
        expect(pnpmLog).toContain("ENV HOST=127.0.0.1 PORT=4545 PUBLIC=http://127.0.0.1:4545");

        expect(nodeLog).toContain("/api/bootstrap/claim-instance-admin");
        expect(nodeLog).toContain("AUTH_COOKIE=session=stub-cookie");
        expect(nodeLog).not.toContain("/api/invites/");

        expect(npxLog).toContain("CMD:playwright test --config tests/release-smoke/playwright.config.ts --headed");
        expect(npxLog).toContain("ENV BASE=http://127.0.0.1:4545 EMAIL=smoke@example.com PASSWORD=super-secret-password");
    });

    it("reassigns the smoke port when the requested host port is unavailable", async () => {
        const { stdout, stderr, pnpmLog, nodeLog, npxLog } = await runReleaseSmokeScript({
            hostPort: "3232",
            busyPorts: ["3232"],
            fallbackPort: "4546",
        });

        expect(`${stdout}${stderr}`).toContain(
            "requested HOST_PORT 3232 unavailable; using 4546 for local release smoke",
        );
        expect(pnpmLog).toContain("ENV HOST=127.0.0.1 PORT=4546 PUBLIC=http://127.0.0.1:4546");
        expect(nodeLog).toContain("REQUESTED_PORT=3232");
        expect(npxLog).toContain("ENV BASE=http://127.0.0.1:4546 EMAIL=smoke@example.com PASSWORD=super-secret-password");
    });
});