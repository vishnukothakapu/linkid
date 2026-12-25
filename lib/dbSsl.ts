import type { PoolConfig } from "pg";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const DUMMY_SOCKET_HOST = "__linkid_unix_socket__";

type SslResolution = {
  ssl: PoolConfig["ssl"];
  explicitDisable: boolean;
  hasCustomCertParams: boolean;
};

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

function getLastParam(url: URL, name: string): string | undefined {
  const values = url.searchParams.getAll(name);
  return values.length > 0 ? values[values.length - 1] : undefined;
}

function isLocalHost(host: string): boolean {
  return host.startsWith("/") || LOCAL_HOSTS.has(host.toLowerCase());
}

function hasCustomCert(url: URL): boolean {
  return (
    Boolean(getLastParam(url, "sslcert")) ||
    Boolean(getLastParam(url, "sslkey")) ||
    Boolean(getLastParam(url, "sslrootcert"))
  );
}

function resolveSslDetails(connectionString: string | undefined): {
  parsed: { url: URL; isExact: boolean } | null;
  resolution: SslResolution;
} {
  if (!connectionString) {
    return {
      parsed: null,
      resolution: {
        ssl: { rejectUnauthorized: false },
        explicitDisable: false,
        hasCustomCertParams: false,
      },
    };
  }

  const parsed = parseDbUrl(connectionString);
  if (!parsed) {
    return {
      parsed: null,
      resolution: {
        ssl: { rejectUnauthorized: false },
        explicitDisable: false,
        hasCustomCertParams: false,
      },
    };
  }

  const { url } = parsed;
  const hasCustomCertParams = hasCustomCert(url);
  const mode = (getLastParam(url, "sslmode") ?? "").toLowerCase();

  switch (mode) {
    case "disable":
      return {
        parsed,
        resolution: { ssl: false, explicitDisable: true, hasCustomCertParams },
      };
    case "verify-ca":
    case "verify-full":
      return {
        parsed,
        resolution: {
          ssl: { rejectUnauthorized: true },
          explicitDisable: false,
          hasCustomCertParams,
        },
      };
    case "require":
    case "prefer":
    case "allow":
    case "no-verify":
      return {
        parsed,
        resolution: {
          ssl: { rejectUnauthorized: false },
          explicitDisable: false,
          hasCustomCertParams,
        },
      };
    default:
      break;
  }

  const sslParam = (getLastParam(url, "ssl") ?? "").toLowerCase();
  if (sslParam === "0" || sslParam === "false") {
    return {
      parsed,
      resolution: { ssl: false, explicitDisable: true, hasCustomCertParams },
    };
  }
  if (sslParam === "1" || sslParam === "true" || sslParam === "no-verify") {
    return {
      parsed,
      resolution: {
        ssl: { rejectUnauthorized: false },
        explicitDisable: false,
        hasCustomCertParams,
      },
    };
  }

  if (hasCustomCertParams) {
    return {
      parsed,
      resolution: {
        ssl: { rejectUnauthorized: true },
        explicitDisable: false,
        hasCustomCertParams: true,
      },
    };
  }

  const queryHost = getLastParam(url, "host");
  if (queryHost) {
    return {
      parsed,
      resolution: {
        ssl: isLocalHost(queryHost) ? false : { rejectUnauthorized: false },
        explicitDisable: false,
        hasCustomCertParams: false,
      },
    };
  }

  const host = url.hostname.toLowerCase();
  const ssl: PoolConfig["ssl"] =
    host !== DUMMY_SOCKET_HOST && LOCAL_HOSTS.has(host)
      ? false
      : { rejectUnauthorized: false };

  return {
    parsed,
    resolution: { ssl, explicitDisable: false, hasCustomCertParams: false },
  };
}

/**
 * Resolve the `ssl` option for a PostgreSQL connection string.
 *
 * Uses last-value precedence for repeated query parameters (`sslmode`, `ssl`,
 * `host`) and checks the query `host` parameter before falling back to the
 * authority host, matching `pg-connection-string`.
 *
 * - `sslmode=disable` (or `ssl=0` / `ssl=false`) -> SSL off
 * - `sslmode=verify-ca` / `verify-full`, or cert params (`sslcert`/`sslkey`/`sslrootcert`) -> SSL with verification
 * - `sslmode=require` / `prefer` / `allow` / `no-verify` -> SSL without verification
 * - no `sslmode` / `ssl` / cert params:
 *     - effective loopback host (`localhost`, `127.0.0.1`, `[::1]`) or Unix socket -> SSL off
 *     - any other host -> SSL with `rejectUnauthorized: false` (prior behavior)
 *
 * Unparseable URLs keep the previous behavior (SSL enabled, no verify).
 */
export function resolvePgSsl(connectionString: string | undefined): PoolConfig["ssl"] {
  return resolveSslDetails(connectionString).resolution.ssl;
}

/**
 * Build a `pg.PoolConfig` whose resolved `ssl` setting is preserved by `pg`
 * instead of being overwritten by `pg-connection-string`'s `sslmode` / `ssl`
 * parser (where `sslmode=require|prefer|allow` defaults to `{}` strict verify
 * and `ssl=false` remains a truthy string).
 *
 * When custom TLS file parameters (`sslcert`, `sslkey`, `sslrootcert`) are set
 * without an explicit disable setting, the original connection string is
 * preserved so `pg` still loads them from disk.
 */
export function resolvePgPoolConfig(connectionString: string | undefined): PoolConfig {
  const { parsed, resolution } = resolveSslDetails(connectionString);
  const { ssl, explicitDisable, hasCustomCertParams } = resolution;

  if (!connectionString || !parsed) {
    return { connectionString, ssl };
  }

  if (explicitDisable || !hasCustomCertParams) {
    const { url, isExact } = parsed;
    url.searchParams.delete("sslmode");
    url.searchParams.delete("ssl");
    url.searchParams.delete("uselibpqcompat");
    if (explicitDisable) {
      url.searchParams.delete("sslcert");
      url.searchParams.delete("sslkey");
      url.searchParams.delete("sslrootcert");
    }
    const serialized = isExact
      ? url.toString()
      : url.toString().replace(`@${DUMMY_SOCKET_HOST}/`, "@/");
    return { connectionString: serialized, ssl };
  }

  return { connectionString, ssl };
}
