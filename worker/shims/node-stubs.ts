/**
 * Minimal node builtin stubs for the mongodb driver bundle in workerd.
 *
 * workerd implements a subset of node builtins under nodejs_compat (crypto,
 * events, util, stream, net, tls, timers, process, path, url, zlib, …).
 * The mongodb driver additionally requires fs/http/https/http2/os/dns/
 * child_process at module load (never on the paths this deployment runs),
 * plus optional peer deps (kerberos, snappy, @mongodb-js/zstd, socks,
 * mongodb-client-encryption, gcp-metadata) whose require MUST throw to keep
 * the driver's optional-feature fallbacks working.
 */

function unavailable(name: string): ProxyHandler<Record<string, unknown>> {
  return {
    get(_target, property) {
      if (property === "__esModule") return false;
      throw new Error(`node:${name} is not available in workerd (mongodb called ${name}.${String(property)})`);
    },
  };
}

export const fsShim = {
  existsSync: () => false,
  readFileSync: () => {
    throw new Error("node:fs is not available in workerd (mongodb SNAPSHOT path reached)");
  },
  promises: {
    access: async () => {
      throw new Error("node:fs is not available in workerd (mongodb SNAPSHOT path reached)");
    },
    readFile: async () => {
      throw new Error("node:fs is not available in workerd (mongodb SNAPSHOT path reached)");
    },
  },
};

export const httpShim = new Proxy({} as Record<string, unknown>, unavailable("http"));
export const httpsShim = new Proxy({} as Record<string, unknown>, unavailable("https"));
// @smithy/node-http-handler reads http2.constants at module load; expose an
// empty constants object and throw only when a call is actually made.
export const http2Shim = new Proxy({ constants: {} } as Record<string, unknown>, {
  get(target, property) {
    if (property === "__esModule") return false;
    if (property === "constants") return target.constants;
    throw new Error(`node:http2 is not available in workerd (mongodb/aws-sdk called http2.${String(property)})`);
  },
});
export const dnsShim = new Proxy({} as Record<string, unknown>, unavailable("dns"));
export const childProcessShim = new Proxy({} as Record<string, unknown>, unavailable("child_process"));

/** os is used for client metadata (platform strings, hostname). */
export const osShim = {
  hostname: () => "agent-utils-worker",
  platform: () => "posix",
  type: () => "Linux",
  release: () => "workerd",
  arch: () => "x64",
  homedir: () => "/",
  tmpdir: () => "/tmp",
  userInfo: () => ({ username: "worker", uid: -1, gid: -1, shell: null, homedir: "/" }),
  cpus: () => [],
  totalmem: () => 0,
  freemem: () => 0,
  uptime: () => 0,
  EOL: "\n",
};
