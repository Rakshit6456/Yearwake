import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// The live site gets its headers from public/_headers. Dev uses the same policy, loosened
// only for hot reload, so anything the policy would block also fails while developing.
const devHeaders = () => {
  const csp = readFileSync("public/_headers", "utf8").match(/Content-Security-Policy: (.+)/)![1]
    .replace("script-src 'self'", "script-src 'self' 'unsafe-eval'")
    .replace("connect-src 'self'", "connect-src 'self' ws: wss:");
  return [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: csp }, { key: "Referrer-Policy", value: "no-referrer" }] }];
};

const config: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: import.meta.dirname },
  // Plain files in out/, with no server.
  ...(dev ? { headers: async () => devHeaders() } : { output: "export" as const }),
};
export default config;
