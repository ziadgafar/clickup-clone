// node scripts/databases.check.js — offline check of the Databases page's server code against a made-up Supabase.
import assert from "node:assert/strict";
import { createCipheriv, createECDH, randomBytes } from "node:crypto";
import http from "node:http";
import { finishLogin, startLogin } from "../api/_databases/cli.js";
import { decrypt, encrypt } from "../api/_databases/crypt.js";
import { checkToken, details, loadAccount, merge, totals } from "../api/_databases/supabase.js";

const A = "a".repeat(20), seen = [], logins = {};
const USERS = { sbp_one: ["u1", "one@example.com"], sbp_two: ["u2", "two@example.com"] };
const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const out = (v, code = 200) => res.writeHead(code).end(JSON.stringify(v));
  const token = (req.headers.authorization ?? "").slice(7), u = USERS[token], url = req.url.replace("/v1", "").split("?")[0];
  seen.push({ url, body });
  if (url.startsWith("/platform/")) return logins[req.url] ? out(logins[req.url]) : out({}, 404);
  if (token === "sbp_down") return res.writeHead(503, { "retry-after": "Tue, 15 Dec 2026 15:00:00 GMT" }).end("{}");
  if (!u) return out({}, 401);
  const project = { ref: A, name: "shop", status: "ACTIVE_HEALTHY", organization_slug: "acme", region: "eu-central-1", created_at: "2026-01-02T03:04:05Z" };
  const routes = {
    "/profile": { primary_email: u[1], gotrue_id: u[0] },
    "/organizations": [{ slug: "acme", name: "Acme" }],
    "/projects": [project],
    "/organizations/acme": { name: "Acme", plan: "pro" },
    "/organizations/acme/members": [
      { user_id: "u1", user_name: "One", email: "one@example.com", role_name: "Developer", mfa_enabled: false },
      { user_id: "u2", user_name: "Two", email: "two@example.com", role_name: "Owner", mfa_enabled: true },
    ],
    "/organizations/acme/projects": { projects: [{ ref: A, name: "shop", status: "ACTIVE_HEALTHY", databases: [] }], pagination: { count: 1 } },
    [`/projects/${A}/config/auth`]: { external_google_enabled: true, external_google_secret: "LEAK", smtp_pass: "LEAK" },
    [`/projects/${A}/database/query/read-only`]: [{ n: "42" }],
  };
  return url in routes ? out(routes[url]) : out({}, 403);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
process.env.SUPABASE_API_URL = `http://127.0.0.1:${server.address().port}`;
process.env.TOKEN_KEY = randomBytes(32).toString("base64");

// Encrypted tokens open only for the person they belong to.
const sealed = encrypt("sbp_secret", "me");
assert.equal(decrypt(sealed, "me"), "sbp_secret");
assert.throws(() => decrypt(sealed, "someone-else"));

await assert.rejects(checkToken("sbp_two", "one@example.com"), /belongs to two@example.com/);
await assert.rejects(checkToken("hello", "one@example.com"), /starts with sbp_/);
await assert.rejects(loadAccount("sbp_down", "x@example.com"), /under maintenance, expected back at/);

// A project two logins can reach appears once, strongest role first.
const all = merge([{ id: "1", data: await loadAccount("sbp_one", "one@example.com") }, { id: "2", data: await loadAccount("sbp_two", "two@example.com") }]);
assert.equal(all.length, 1);
assert.deepEqual(all[0].logins.map((l) => [l.account, l.role]), [["2", "Owner"], ["1", "Developer"]]);

const d = await details(["sbp_one"], A);
assert.ok(!JSON.stringify(d).includes("LEAK"));
assert.ok(!seen.some((s) => s.url.includes("query")), "details never queries the database");
await totals(["sbp_one"], A);
assert.ok(seen.filter((s) => s.url.includes("query")).every((s) => s.url.endsWith("/read-only") && /^select /.test(JSON.parse(s.body).query)));

// CLI login: play Supabase's side of the key exchange.
const { url, secret } = startLogin(), p = new URL(url).searchParams, pair = createECDH("prime256v1"), nonce = randomBytes(12);
pair.generateKeys();
const c = createCipheriv("aes-256-gcm", pair.computeSecret(Buffer.from(p.get("public_key"), "hex")), nonce);
const access_token = Buffer.concat([c.update("sbp_two"), c.final(), c.getAuthTag()]).toString("hex");
logins[`/platform/cli/login/${p.get("session_id")}?device_code=abcd1234`] = { access_token, public_key: pair.getPublicKey("hex"), nonce: nonce.toString("hex") };
await assert.rejects(finishLogin(secret, "wrong"), /did not accept that code/);
assert.deepEqual(await finishLogin(secret, "abcd1234"), { token: "sbp_two", email: "two@example.com" });

server.close();
console.log("databases check ok");
