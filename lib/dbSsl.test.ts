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

test("missing or unparseable connection strings keep SSL enabled", () => {
  assert.deepEqual(resolvePgSsl(undefined), { rejectUnauthorized: false });
  assert.deepEqual(resolvePgSsl("not a url"), { rejectUnauthorized: false });
});

test("resolvePgPoolConfig prevents pg from overwriting resolved SSL settings", () => {
  const cases: Array<[string, unknown]> = [
    ["postgresql://postgres:password@localhost:5432/linkid", false],
    ["postgresql://postgres:password@localhost:5432/linkid?sslmode=disable", false],
    ["postgresql://user:pass@db.example.com:5432/linkid?ssl=false", false],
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
