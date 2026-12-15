export const API = () => (!process.env.VERCEL && process.env.SUPABASE_API_URL) || "https://api.supabase.com";
export class Fail extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
// A time in {braces} is shown in the reader's own time zone by the page.
export async function call(token, url, body) {
  let r;
  try {
    r = await fetch(API() + "/v1" + url, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: { authorization: "Bearer " + token, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body),
    });
  }
  catch {
    throw new Fail(502, "Could not reach Supabase");
  }
  if (r.ok)
    return r.json();
  if (r.status === 503) {
    const until = new Date(r.headers.get("retry-after") ?? "");
    throw new Fail(503, "Supabase is under maintenance" + (isNaN(+until) ? ". Try again later" : `, expected back at {${until.toISOString()}}`));
  }
  throw new Fail(r.status, { 401: "Token is invalid or expired", 403: "Token or role lacks this permission", 404: "Not available for this project", 429: "Too many requests, try again in a minute" }[r.status] ?? `Supabase returned an error (${r.status})`);
}
const why = (e) => e instanceof Fail ? e.message : "Unexpected response from Supabase";
export async function checkToken(token, email) {
  if (!/^sbp_[\w-]{1,400}$/.test(token))
    throw new Fail(400, "A Supabase access token starts with sbp_");
  const [a, b] = await Promise.allSettled([call(token, "/organizations"), call(token, "/projects")]);
  if (a.status === "rejected" && b.status === "rejected")
    throw new Fail(400, `Supabase did not accept this token: ${why(a.reason)}`);
  // People with several emails often create a token while logged in to the wrong one. Supabase says whose it is.
  const real = await call(token, "/profile").then(x => x.primary_email, () => null);
  if (real && real.toLowerCase() !== email.trim().toLowerCase())
    throw new Fail(400, `This token belongs to ${real}, not ${email}. Log in to Supabase as ${email} and create the token again, or change the email above to ${real}`);
}
export async function loadAccount(token, email) {
  const warnings = [], orgs = {}, projects = {};
  const soft = async (what, p) => { try {
    return await p;
  }
  catch (e) {
    warnings.push(`${what}: ${why(e)}`);
    return null;
  } };
  const [profile, orgRes, projRes] = await Promise.all([
    call(token, "/profile").catch(() => null),
    call(token, "/organizations").then(v => ({ v }), e => ({ e })), call(token, "/projects").then(v => ({ v }), e => ({ e }))
  ]);
  if (orgRes.e && projRes.e)
    throw orgRes.e;
  if (orgRes.e)
    warnings.push(`Organizations: ${why(orgRes.e)}`);
  if (projRes.e)
    warnings.push(`Projects: ${why(projRes.e)}`);
  const slugs = new Map((orgRes.v ?? []).map((o) => [o.slug, o.name]));
  for (const p of projRes.v ?? []) {
    if (!slugs.has(p.organization_slug))
      slugs.set(p.organization_slug, p.organization_slug);
    projects[p.ref] = { ref: p.ref, name: p.name, org: p.organization_slug, region: p.region, status: p.status, created: p.created_at, postgres: p.database?.version };
  }
  await Promise.all([...slugs].map(async ([slug, name]) => {
    const s = encodeURIComponent(slug);
    const listAll = async () => {
      const all = [];
      for (;;) {
        const page = await call(token, `/organizations/${s}/projects?limit=100&offset=${all.length}`);
        all.push(...page.projects);
        if (!page.projects.length || all.length >= page.pagination.count)
          return all;
      }
    };
    const [info, members, list] = await Promise.all([
      soft(`${name} plan`, call(token, `/organizations/${s}`)), soft(`${name} members`, call(token, `/organizations/${s}/members`)), soft(`${name} projects`, listAll())
    ]);
    const mail = (profile?.primary_email ?? email).toLowerCase();
    const mine = members?.find((m) => (profile && m.user_id === profile.gotrue_id) || m.email?.toLowerCase() === mail);
    orgs[slug] = { name: info?.name ?? name, plan: info?.plan ?? null, role: mine?.role_name ?? null,
      members: members?.map((m) => ({ name: m.user_name, email: m.email ?? null, role: m.role_name, mfa: !!m.mfa_enabled })) ?? null };
    for (const p of list ?? []) {
      const db = p.databases?.find((d) => d.type === "PRIMARY");
      const base = projects[p.ref] ?? { ref: p.ref, name: p.name, org: slug, region: p.region, status: p.status, created: p.inserted_at };
      projects[p.ref] = { ...base, branch: p.is_branch, compute: db?.infra_compute_size };
    }
  }));
  return { at: new Date().toISOString(), warnings, orgs, projects };
}
const ROLES = ["owner", "administrator", "developer", "read-only"];
const rank = (l) => { const i = ROLES.indexOf(String(l.role).toLowerCase()); return i < 0 ? ROLES.length : i; };
export function merge(loaded) {
  const out = new Map();
  for (const { id, data } of loaded)
    for (const p of Object.values(data.projects)) {
      const org = data.orgs[p.org], known = out.get(p.ref);
      out.set(p.ref, { ...p, ...known, orgName: known?.orgName ?? org.name, plan: known?.plan ?? org.plan, members: known?.members ?? org.members,
        logins: [...(known?.logins ?? []), { account: id, role: org.role }].sort((a, b) => rank(a) - rank(b)) }); // strongest role first
    }
  return [...out.values()];
}
// Each section succeeds or explains itself, so one missing permission never blanks the page.
async function sections(jobs) {
  const done = await Promise.all(Object.entries(jobs).map(async ([k, f]) => {
    try {
      return [k, { value: await f() }];
    }
    catch (e) {
      return [k, { error: why(e) }];
    }
  }));
  return Object.fromEntries(done);
}
// Tries each login that can see the project, strongest role first.
async function viaAny(tokens, ref, url, body) {
  let last = new Fail(404, "No connected account can open this project");
  for (const t of tokens) {
    try {
      return await call(t, `/projects/${ref}${url}`, body);
    }
    catch (e) {
      last = e;
      if (!(e instanceof Fail) || ![401, 403].includes(e.status))
        throw e;
    }
  }
  throw last;
}
export function details(tokens, ref) {
  const get = (url, pick) => async () => pick(await viaAny(tokens, ref, url));
  const lints = (x) => x.lints.map((l) => ({ title: l.title, level: l.level, detail: l.detail }));
  return sections({
    health: get("/health?services=auth,db,rest,realtime,storage,pooler", x => x.map((s) => ({ name: s.name, status: s.status }))),
    disk: get("/config/disk/util", x => ({ used: x.metrics.fs_used_bytes, size: x.metrics.fs_size_bytes })),
    requests: get("/analytics/endpoints/usage.api-requests-count", x => { if (x.error || !x.result)
      throw new Fail(502, "Supabase could not count requests"); return x.result[0]?.count ?? 0; }),
    backups: get("/database/backups", x => {
      const last = x.backups.filter((b) => b.status === "COMPLETED").map((b) => b.inserted_at).sort().at(-1);
      const physical = x.physical_backup_data?.latest_physical_backup_date_unix;
      return { pitr: !!x.pitr_enabled, last: last ?? (physical ? new Date(physical * 1000).toISOString() : null) };
    }),
    addons: get("/billing/addons", x => x.selected_addons.map((a) => a.variant.name)),
    functions: get("/functions", x => x.map((f) => ({ name: f.name, status: f.status, jwt: !!f.verify_jwt }))),
    buckets: get("/storage/buckets", x => x.map((b) => ({ name: b.name, public: !!b.public }))),
    migrations: get("/database/migrations", x => ({ count: x.length, last: x.map((m) => m.version).sort().at(-1) ?? null })),
    // This response also holds SMTP and provider secrets, so only these fields are passed on.
    auth: get("/config/auth", x => ({ signup: !x.disable_signup, minPassword: x.password_min_length ?? null, leaked: !!x.password_hibp_enabled, mfa: !!x.mfa_totp_verify_enabled,
      providers: Object.keys(x).map(k => k.match(/^external_(?!anonymous)(.+)_enabled$/)).filter(m => m && x[m[0]] === true).map(m => m[1].replace(/_oidc$/, "").replaceAll("_", " ")) })),
    security: get("/advisors/security", lints),
    performance: get("/advisors/performance", lints),
  });
}
// Fixed queries. The browser can never send SQL. Only counts and table structure come back.
const TABLES = `select n.nspname as schema, c.relname as name, greatest(c.reltuples, 0)::bigint as rows,
 (select pg_catalog.array_agg(a.attname::text order by a.attnum) from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r','p') and not c.relispartition and n.nspname !~ '^pg_'
 and n.nspname not in ('information_schema','auth','storage','realtime','vault','extensions','graphql','graphql_public','supabase_functions','supabase_migrations','net','cron','pgsodium','pgbouncer')
 order by 1, 2`;
export function totals(tokens, ref) {
  const q = (query) => viaAny(tokens, ref, "/database/query/read-only", { query, disable_statement_timeout: false });
  const n = (sql) => async () => Number((await q(sql))[0].n);
  return sections({
    tables: async () => (await q(TABLES)).map((t) => ({ schema: t.schema, name: t.name, rows: Number(t.rows), columns: t.columns ?? [] })),
    size: n("select pg_catalog.pg_database_size(pg_catalog.current_database())::bigint as n"),
    users: n("select count(*)::bigint as n from auth.users"), files: n("select count(*)::bigint as n from storage.objects"),
  });
}
