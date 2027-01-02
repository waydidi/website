// Type for the Workers runtime module `cloudflare:workers` (provided by Cloudflare at
// runtime). Bindings (DB, BUCKET, …) and secrets are read by name from `env`.
declare module "cloudflare:workers" {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export const env: Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export class DurableObject { ctx: any; env: any; constructor(ctx: any, env: any); }
}

// Build-scoped identifier injected by Vite `define` in vite.config.ts so each
// Worker deploy gets a distinct edge-cache namespace in `caches.default`.
declare const __WD_BUILD_ID__: string | undefined;
