import { execSync } from "node:child_process";
import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

// Unique per-build identifier injected into the Worker bundle (`__WD_BUILD_ID__`)
// so a new deploy immediately busts pre-deploy HTML in Cloudflare `caches.default`.
function resolveBuildId(command: "build" | "serve"): string {
  if (command !== "build") return "dev";
  const explicit = (process.env.WD_BUILD_ID ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 64);
  if (explicit) return explicit;
  let gitSha = (
    process.env.WORKERS_CI_COMMIT_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    ""
  )
    .trim()
    .replace(/[^a-fA-F0-9]/g, "")
    .slice(0, 12);
  if (!gitSha) {
    try {
      gitSha = execSync("git rev-parse --short=12 HEAD", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      })
        .trim()
        .replace(/[^a-fA-F0-9]/g, "")
        .slice(0, 12);
    } catch {
      gitSha = "";
    }
  }
  const stamp = Date.now().toString(36);
  return `${gitSha || "nogit"}-${stamp}`;
}

// Must match the Worker connected to this repo in Cloudflare Workers Builds,
// or every Git build fails before it deploys. Set WAYDIDI_ENV=staging for
// isolated staging builds/deploys without affecting production defaults.
const IS_STAGING = process.env.WAYDIDI_ENV === "staging";
const WORKER_NAME = process.env.WORKER_NAME || (IS_STAGING ? "waydidi-website-staging" : "waydidi-website");

// The D1 database bound to the Worker as DB. Not a secret: the ID only resolves
// inside the owning Cloudflare account.
const D1_DATABASE_NAME = process.env.D1_DATABASE_NAME || (IS_STAGING ? "waydidi-website-db-staging" : "waydidi-website-db");
const D1_DATABASE_ID = process.env.D1_DATABASE_ID || (IS_STAGING ? "8a04d1eb-9e98-41fa-8306-38b8e9a6b3c6" : "604fb8a6-cdac-4b81-9e3b-63e170d23da8");

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

// R2 is not enabled on the production account, and deploying a binding to a
// bucket that does not exist fails the deploy. Local dev keeps an emulated
// bucket; a build binds a real one only when R2_BUCKET_NAME names it. Every
// BUCKET use in the app already degrades when the binding is absent.
function bindingConfig(command: "build" | "serve") {
  const r2BucketName =
    command === "build" ? process.env.R2_BUCKET_NAME : "site-creator-r2";
  return {
    name: WORKER_NAME,
    main: "./worker/index.ts",
    compatibility_flags: ["nodejs_compat"],
    // Keep variables set in the Cloudflare dashboard across Git deploys;
    // without this, wrangler deploy deletes any not declared here.
    keep_vars: true,
    // Run database-heavy requests close to the D1 database instead of next to
    // each visitor: pages with several queries finish sooner.
    placement: { mode: "smart" as const },
    // Workers Logs: keeps every request's log, CPU time and errors (such as 1102 "exceeded
    // resource limits") for a few days in Cloudflare → Workers → waydidi-website → Logs.
    observability: { enabled: true, head_sampling_rate: 1 },
    // Runs worker/index.ts "scheduled": trip reminders and operations alerts.
    triggers: { crons: ["*/5 * * * *", "* * * * *"] },
    d1_databases: d1
      ? [
          {
            binding: d1,
            database_name: D1_DATABASE_NAME,
            database_id: D1_DATABASE_ID,
          },
        ]
      : [],
    // Non (chat assistant): one Durable Object per chat for the 5 s wait and long-running replies.
    durable_objects: { bindings: [{ name: "NON_AGENT", class_name: "NonChat" }] },
    migrations: [{ tag: "non-chat-v1", new_sqlite_classes: ["NonChat"] }],
    r2_buckets:
      r2 && r2BucketName ? [{ binding: r2, bucket_name: r2BucketName }] : [],
    // Vectorize is bound only when VECTORIZE_INDEX_NAME is configured so Git deploys
    // never fail before `wrangler vectorize create` provisions the index.
    vectorize: process.env.VECTORIZE_INDEX_NAME
      ? [{ binding: "VECTORIZE", index_name: process.env.VECTORIZE_INDEX_NAME }]
      : [],
  };
}

export default defineConfig(async ({ command }) => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");
  const buildId = resolveBuildId(command);

  return {
    define: {
      __WD_BUILD_ID__: JSON.stringify(buildId),
    },
    server: {
      host: "0.0.0.0",
      allowedHosts: ["terminal.local"],
      ...(isCodexSeatbeltSandbox
        ? { watch: { useFsEvents: false, usePolling: true } }
        : {}),
    },
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: bindingConfig(command),
      }),
    ],
  };
});
