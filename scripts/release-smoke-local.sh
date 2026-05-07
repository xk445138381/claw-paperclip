#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

resolve_available_host_port() {
  REQUESTED_PORT="$1" node <<'NODE'
import { createServer } from "node:net";

// release-smoke-port-probe
const requestedRaw = process.env.REQUESTED_PORT?.trim() ?? "";

async function canBind(port) {
  return await new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

async function allocateEphemeralPort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to allocate smoke port")));
        return;
      }
      server.close((error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

if (!requestedRaw) {
  process.stdout.write(String(await allocateEphemeralPort()));
  process.exit(0);
}

const requestedPort = Number(requestedRaw);
if (!Number.isInteger(requestedPort) || requestedPort < 1 || requestedPort > 65535) {
  console.error(`Invalid HOST_PORT: ${requestedRaw}`);
  process.exit(1);
}

process.stdout.write(
  String((await canBind(requestedPort)) ? requestedPort : await allocateEphemeralPort()),
);
NODE
}

REQUESTED_HOST_PORT="${HOST_PORT:-3232}"
HOST_PORT="$(resolve_available_host_port "$REQUESTED_HOST_PORT")"
if [[ "$HOST_PORT" != "$REQUESTED_HOST_PORT" ]]; then
  echo "requested HOST_PORT $REQUESTED_HOST_PORT unavailable; using $HOST_PORT for local release smoke" >&2
fi
PAPERCLIPAI_VERSION="${PAPERCLIPAI_VERSION:-latest}"
DATA_DIR="${DATA_DIR:-$REPO_ROOT/data/release-smoke-local}"
IMAGE_NAME="${IMAGE_NAME:-paperclip-release-smoke}"
CONTAINER_NAME="${IMAGE_NAME//[^a-zA-Z0-9_.-]/-}"
BASE_URL="http://127.0.0.1:${HOST_PORT}"

SMOKE_EMAIL="${SMOKE_ADMIN_EMAIL:-smoke-admin@paperclip.local}"
SMOKE_PASSWORD="${SMOKE_ADMIN_PASSWORD:-paperclip-smoke-password}"
SMOKE_NAME="${SMOKE_ADMIN_NAME:-Smoke Admin}"
SERVER_PID=""
LOCAL_DATA_DIR=""
SERVER_LOG=""

cleanup() {
  if [[ -n "$SERVER_PID" ]]; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
  fi
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  if [[ -n "$LOCAL_DATA_DIR" ]]; then
    rm -rf "$LOCAL_DATA_DIR" >/dev/null 2>&1 || true
  fi
}

trap cleanup EXIT INT TERM

cd "$REPO_ROOT"

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  SMOKE_DETACH=true \
  HOST_PORT="$HOST_PORT" \
  DATA_DIR="$DATA_DIR" \
  IMAGE_NAME="$IMAGE_NAME" \
  PAPERCLIPAI_VERSION="$PAPERCLIPAI_VERSION" \
  SMOKE_ADMIN_EMAIL="$SMOKE_EMAIL" \
  SMOKE_ADMIN_PASSWORD="$SMOKE_PASSWORD" \
  ./scripts/docker-onboard-smoke.sh
else
  echo "docker daemon unavailable; falling back to local authenticated smoke instance" >&2
  LOCAL_DATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/clawstudio-release-smoke.XXXXXX")"
  SERVER_LOG="${LOCAL_DATA_DIR}/server.log"

  PAPERCLIP_DEPLOYMENT_MODE=authenticated \
  PAPERCLIP_DEPLOYMENT_EXPOSURE=private \
  PAPERCLIP_PUBLIC_URL="$BASE_URL" \
  HOST=127.0.0.1 \
  PORT="$HOST_PORT" \
  pnpm clawstudio onboard --yes --bind lan --data-dir "$LOCAL_DATA_DIR" >"$SERVER_LOG" 2>&1 &
  SERVER_PID=$!

  BASE_URL="$BASE_URL" SERVER_PID="$SERVER_PID" node <<'NODE'
const base = process.env.BASE_URL;
const serverPid = Number(process.env.SERVER_PID || "0");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

for (let i = 0; i < 120; i += 1) {
  try {
    const res = await fetch(`${base}/api/health`);
    if (res.ok) {
      process.exit(0);
    }
  } catch {
    // wait and retry
  }

  if (serverPid > 0) {
    try {
      process.kill(serverPid, 0);
    } catch {
      console.error("local smoke server exited before becoming ready");
      process.exit(1);
    }
  }

  await delay(1000);
}

console.error("timed out waiting for local smoke server health endpoint");
process.exit(1);
NODE

  auth_cookie="$(SMOKE_EMAIL="$SMOKE_EMAIL" SMOKE_PASSWORD="$SMOKE_PASSWORD" SMOKE_NAME="$SMOKE_NAME" BASE_URL="$BASE_URL" node <<'NODE'
const base = process.env.BASE_URL;
const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
const name = process.env.SMOKE_NAME;

const post = async (path, payload, cookie = "") => {
  const headers = {
    "content-type": "application/json",
    origin: base,
  };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  return {
    ok: res.ok,
    status: res.status,
    setCookie: res.headers.get("set-cookie") || "",
    body: await res.text(),
  };
};

let result = await post("/api/auth/sign-up/email", { name, email, password });
if (!result.ok) {
  result = await post("/api/auth/sign-in/email", { email, password });
}

if (!result.ok) {
  console.error("failed to sign up/sign in release smoke admin user");
  console.error(result.body);
  process.exit(1);
}

const cookie = result.setCookie.split(";")[0];
if (!cookie) {
  console.error("release smoke auth did not return a session cookie");
  process.exit(1);
}

process.stdout.write(cookie);
NODE
  )"

  BASE_URL="$BASE_URL" AUTH_COOKIE="$auth_cookie" node <<'NODE'
const base = process.env.BASE_URL;
const authCookie = process.env.AUTH_COOKIE;

const res = await fetch(`${base}/api/bootstrap/claim-instance-admin`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    origin: base,
    cookie: authCookie,
  },
  body: JSON.stringify({}),
});

if (res.status === 201 || res.status === 409) {
  process.exit(0);
}

console.error(`bootstrap claim failed with status ${res.status}`);
console.error(await res.text());
process.exit(1);
NODE

  if [[ -z "$auth_cookie" ]]; then
    echo "failed to establish local authenticated session for smoke admin" >&2
    exit 1
  fi
fi

PAPERCLIP_RELEASE_SMOKE_BASE_URL="$BASE_URL" \
PAPERCLIP_RELEASE_SMOKE_EMAIL="$SMOKE_EMAIL" \
PAPERCLIP_RELEASE_SMOKE_PASSWORD="$SMOKE_PASSWORD" \
npx playwright test --config tests/release-smoke/playwright.config.ts "$@"
