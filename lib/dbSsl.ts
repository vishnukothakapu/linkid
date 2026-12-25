import type { PoolConfig } from "pg";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const DUMMY_SOCKET_HOST = "__linkid_unix_socket__";

function parseDbUrl(connectionString: string): { url: URL; isExact: boolean } | null {
  try {
    return { url: new URL(connectionString), isExact: true };
  } catch {
    try {
      return {
        url: new URL(connectionString.replace("@/", `@${DUMMY_SOCKET_HOST}/`)),
        isExact: false,
      };
    } catch {
      return null;
    }
  }
}

/**
 * Resolve the `ssl` option for a PostgreSQL connection string.
 *
 * - `sslmode=disable` (or `ssl=0` / `ssl=false`) -> SSL off (e.g. local Docker Postgres)
 * - `sslmode=verify-ca` / `verify-full` -> SSL with certificate verification
 * - `sslmode=require` / `prefer` / `allow` / `no-verify` -> SSL without certificate verification
 * - no `sslmode`:
 *     - loopback host (`localhost`, `127.0.0.1`, `[::1]`) or Unix socket -> SSL off,
 *       since local Postgres (including the bundled docker-compose service) has SSL disabled
 *     - any other host -> SSL with `rejectUnauthorized: false` (prior behavior)
 *
 * Unparseable URLs keep the previous behavior (SSL enabled, no verify).
 */
export function resolvePgSsl(connectionString: string | undefined): PoolConfig["ssl"] {
  if (!connectionString) return { rejectUnauthorized: false };

  const parsed = parseDbUrl(connectionString);
  if (!parsed) return { rejectUnauthorized: false };

  const { url } = parsed;
  const mode = (url.searchParams.get("sslmode") ?? "").toLowerCase();

  switch (mode) {
    case "disable":
      return false;
    case "verify-ca":
    case "verify-full":
      return { rejectUnauthorized: true };
    case "require":
    case "prefer":
    case "allow":
    case "no-verify":
      return { rejectUnauthorized: false };
    default:
      break;
  }

  const sslParam = (url.searchParams.get("ssl") ?? "").toLowerCase();
  if (sslParam === "0" || sslParam === "false") return false;
  if (sslParam === "1" || sslParam === "true" || sslParam === "no-verify") {
    return { rejectUnauthorized: false };
  }

  const queryHost = url.searchParams.get("host") ?? "";
  if (queryHost.startsWith("/") || LOCAL_HOSTS.has(queryHost.toLowerCase())) {
    return false;
  }

  const host = url.hostname.toLowerCase();
  if (host !== DUMMY_SOCKET_HOST && LOCAL_HOSTS.has(host)) return false;

  return { rejectUnauthorized: false };
}

/**
 * Build a `pg.PoolConfig` whose resolved `ssl` setting is preserved by `pg`
 * instead of being overwritten by `pg-connection-string`'s `sslmode` / `ssl`
 * parser (where `sslmode=require|prefer|allow` defaults to `{}` strict verify
 * and `ssl=false` remains a truthy string).
 *
 * When custom TLS file parameters (`sslcert`, `sslkey`, `sslrootcert`) are set
 * with SSL enabled, the original connection string is preserved so `pg` still
 * loads them from disk.
 */
export function resolvePgPoolConfig(connectionString: string | undefined): PoolConfig {
  const ssl = resolvePgSsl(connectionString);
  if (!connectionString) return { connectionString, ssl };

  const parsed = parseDbUrl(connectionString);
  if (!parsed || !parsed.isExact) return { connectionString, ssl };

  const { url } = parsed;
  const hasCustomCertParams =
    url.searchParams.has("sslcert") ||
    url.searchParams.has("sslkey") ||
    url.searchParams.has("sslrootcert");

  if (ssl === false || !hasCustomCertParams) {
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    url.searchParams.delete("uselibpqcompat");
    if (ssl === false) {
      url.searchParams.delete("sslcert");
      url.searchParams.delete("sslkey");
      url.searchParams.delete("sslrootcert");
    }
    return { connectionString: url.toString(), ssl };
  }

  return { connectionString, ssl };
}
