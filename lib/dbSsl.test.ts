import assert from "node:assert/strict";
import { test } from "node:test";
import pg from "pg";
import { resolvePgPoolConfig, resolvePgSsl } from "./dbSsl";

test("sslmode=disable disables SSL", () => {
  assert.equal(
    resolvePgSsl("postgresql://postgres:password@localhost:5432/linkid?sslmode=disable"),
    false,
  );
});

test("sslmode=disable disables SSL for any host", () => {
  assert.equal(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?sslmode=disable"),
    false,
  );
});

test("ssl=0 and ssl=false disable SSL", () => {
  assert.equal(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?ssl=0"),
    false,
  );
  assert.equal(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?ssl=false"),
    false,
  );
});

test("loopback hosts and Unix sockets disable SSL when no sslmode is given", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(
      resolvePgSsl(`postgresql://postgres:password@${host}:5432/linkid`),
      false,
      host,
    );
  }

  assert.equal(
    resolvePgSsl("postgresql://postgres@/linkid?host=/var/run/postgresql"),
    false,
  );
});

test("effective query host takes precedence over authority host", () => {
  assert.deepEqual(
    resolvePgSsl("postgresql://user:pass@localhost/linkid?host=db.example.com"),
    { rejectUnauthorized: false },
  );
  assert.equal(
    resolvePgSsl("postgresql://user:pass@db.example.com/linkid?host=localhost"),
    false,
  );
  assert.deepEqual(
    resolvePgSsl("postgresql://user:pass@localhost/linkid?host=127.0.0.1&host=db.example.com"),
    { rejectUnauthorized: false },
  );
});

test("repeated SSL parameters follow last-value precedence", () => {
  assert.deepEqual(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?sslmode=no-verify&sslmode=verify-full"),
    { rejectUnauthorized: true },
  );
  assert.deepEqual(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?sslmode=verify-full&sslmode=no-verify"),
    { rejectUnauthorized: false },
  );
  assert.equal(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid?ssl=true&ssl=false"),
    false,
  );
});

test("remote hosts keep SSL without certificate verification by default", () => {
  assert.deepEqual(
    resolvePgSsl("postgresql://user:pass@db.example.com:5432/linkid"),
    { rejectUnauthorized: false },
  );
});

test("sslmode=require, prefer, allow, and no-verify keep SSL without verification", () => {
  for (const mode of ["require", "prefer", "allow", "no-verify"]) {
    assert.deepEqual(
      resolvePgSsl(`postgresql://user:pass@localhost:5432/linkid?sslmode=${mode}`),
      { rejectUnauthorized: false },
      mode,
    );
  }
});

test("sslmode=verify-ca and verify-full enable certificate verification", () => {
  for (const mode of ["verify-ca", "verify-full"]) {
    assert.deepEqual(
      resolvePgSsl(`postgresql://user:pass@db.example.com:5432/linkid?sslmode=${mode}`),
      { rejectUnauthorized: true },
      mode,
    );
  }
});

test("certificate parameters on localhost preserve TLS unless explicitly disabled", () => {
  const certConfig = resolvePgPoolConfig(
    "postgresql://user:pass@localhost/linkid?sslrootcert=/path/ca.pem",
  );
  assert.deepEqual(certConfig.ssl, { rejectUnauthorized: true });
  assert.match(certConfig.connectionString ?? "", /sslrootcert=%2Fpath%2Fca\.pem|sslrootcert=\/path\/ca\.pem/);

  const disabledClient = new pg.Client(
    resolvePgPoolConfig(
      "postgresql://user:pass@localhost/linkid?sslrootcert=/nonexistent/ca.pem&sslmode=disable",
    ),
  );
  assert.equal(disabledClient.ssl, false);
});

test("missing or unparseable connection strings keep SSL enabled", () => {
  assert.deepEqual(resolvePgSsl(undefined), { rejectUnauthorized: false });
  assert.deepEqual(resolvePgSsl("not a url"), { rejectUnauthorized: false });
});

test("resolvePgPoolConfig prevents pg from overwriting resolved SSL settings", () => {
  const cases: Array<[string, unknown]> = [
    ["postgresql://postgres:password@localhost:5432/linkid", false],
    ["postgresql://postgres:password@localhost:5432/linkid?sslmode=disable", false],
    ["postgresql://user:pass@db.example.com:5432/linkid?ssl=false", false],
    ["postgresql://postgres@/linkid?host=/var/run/postgresql&ssl=false", false],
    ["postgresql://postgres@/linkid?host=/var/run/postgresql&sslmode=require", { rejectUnauthorized: false }],
    ["postgresql://user:pass@localhost/linkid?host=db.example.com", { rejectUnauthorized: false }],
    ["postgresql://user:pass@db.example.com:5432/linkid?sslmode=no-verify&sslmode=verify-full", { rejectUnauthorized: true }],
    ["postgresql://user:pass@db.example.com:5432/linkid?sslmode=require", { rejectUnauthorized: false }],
    ["postgresql://user:pass@db.example.com:5432/linkid?sslmode=prefer", { rejectUnauthorized: false }],
    ["postgresql://user:pass@db.example.com:5432/linkid?sslmode=allow", { rejectUnauthorized: false }],
    ["postgresql://user:pass@db.example.com:5432/linkid?sslmode=verify-full", { rejectUnauthorized: true }],
    ["postgresql://user:pass@db.example.com:5432/linkid?pgbouncer=true&sslmode=require", { rejectUnauthorized: false }],
  ];

  for (const [url, expectedSsl] of cases) {
    const client = new pg.Client(resolvePgPoolConfig(url));
    assert.deepEqual(client.ssl, expectedSsl, url);
  }
});
