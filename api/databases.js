// The Databases page. Reads each person's Supabase projects with the tokens they connected (see supabase/009_databases.sql).
import { createClient } from "@supabase/supabase-js";
import { finishLogin, startLogin } from "./_databases/cli.js";
import { decrypt, encrypt } from "./_databases/crypt.js";
import { checkToken, details, Fail, loadAccount, merge, totals } from "./_databases/supabase.js";

const FRESH = 10 * 60 * 1000;
const q = async (query) => {
  const { data, error } = await query;
  if (error) throw error;
  return data;
};

// Uses the caller's own login, not the service role, so row-level security decides whose rows this can touch.
async function session(jwt) {
  const db = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user) throw new Fail(401, "Please log in again");
  const userId = data.user.id;
  const profile = await q(db.from("profiles").select("approved").eq("id", userId).maybeSingle());
  if (!profile?.approved) throw new Fail(403, "An admin needs to approve your account first");
  const accounts = await q(db.from("supabase_accounts").select("*").order("created_at"));
  return { db, userId, rows: accounts.map((a) => ({ ...a, data: a.cache ? JSON.parse(decrypt(a.cache, userId)) : null })) };
}

async function state(s, force) {
  const loaded = await Promise.all(s.rows.map(async (a) => {
    let { data } = a, error = null;
    if (force || !data || Date.now() - Date.parse(data.at) > FRESH) {
      try {
        data = await loadAccount(decrypt(a.token, s.userId), a.email);
        await q(s.db.from("supabase_accounts").update({ cache: encrypt(JSON.stringify(data), s.userId) }).eq("id", a.id));
      }
      catch (e) {
        error = e instanceof Fail ? e.message : "Could not load this account";
      } // keep showing the last good copy
    }
    return { a, data, error };
  }));
  const good = loaded.flatMap(({ a, data }) => data ? [{ id: a.id, data }] : []);
  return {
    accounts: loaded.map(({ a, data, error }) => ({ id: a.id, label: a.label, email: a.email, method: a.method, at: data?.at ?? null, error, warnings: data?.warnings ?? [] })),
    projects: merge(good),
  };
}
function tokensFor(s, ref) {
  const p = merge(s.rows.flatMap(a => a.data ? [{ id: a.id, data: a.data }] : [])).find(p => p.ref === ref);
  if (!p)
    throw new Fail(404, "Project not found. Refresh and try again");
  return { ref: p.ref, tokens: p.logins.map(l => decrypt(s.rows.find(a => a.id === l.account).token, s.userId)) };
}
const str = (v) => { if (typeof v !== "string")
  throw new Fail(400, "Invalid request"); return v.trim(); };
const actions = {
  state: (s, b) => state(s, b.force === true),
  // The private half of the login goes back to the browser encrypted for this person, so nothing is stored in between.
  async cliStart(s) { const { url, secret } = startLogin(); return { url, ticket: encrypt(secret, s.userId) }; },
  async connect(s, b) {
    let token = str(b.token ?? ""), email = str(b.email ?? "");
    if (b.ticket) {
      const login = await finishLogin(decrypt(str(b.ticket), s.userId), str(b.code));
      token = login.token;
      if (!b.id)
        email = login.email;
    }
    if (token)
      await checkToken(token, email);
    const row = { label: str(b.label ?? "") || email.split("@")[0], email: email.toLowerCase(), method: str(b.method) };
    if (!token && !b.id) throw new Fail(400, "Paste the token");
    if (token) Object.assign(row, { token: encrypt(token, s.userId), cache: null });
    const t = s.db.from("supabase_accounts");
    // Connecting the same email again replaces its old token.
    const { id } = await q((b.id ? t.update(row).eq("id", str(b.id)) : t.upsert(row, { onConflict: "user_id,email" })).select("id").single());
    return { id };
  },
  async details(s, b) { const { tokens, ref } = tokensFor(s, b.ref); return details(tokens, ref); },
  async totals(s, b) {
    const { tokens, ref } = tokensFor(s, b.ref);
    const row = await q(s.db.from("supabase_projects").select("totals").eq("ref", ref).maybeSingle());
    if (!row?.totals)
      throw new Fail(403, "Data totals are off for this project");
    return totals(tokens, ref);
  },
};
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).setHeader("Allow", "POST").end();
  try {
    const jwt = (req.headers.authorization ?? "").match(/^Bearer (.+)$/)?.[1];
    if (!jwt) throw new Fail(401, "Please log in again");
    const action = req.query.action;
    if (!Object.hasOwn(actions, action)) throw new Fail(404, "Not found");
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body ?? {};
    return res.status(200).json(await actions[action](await session(jwt), body));
  } catch (e) {
    // 401 from Supabase's API is about the connected token, not this login, and is already worded that way.
    if (e instanceof Fail) return res.status(e.status).json({ error: e.message });
    if (e.code === "23505") return res.status(400).json({ error: "That email is already connected" });
    if (e.code === "23514") return res.status(400).json({ error: "Something in the form is too long or not valid" });
    console.error(e.code ?? "", e.message);
    return res.status(500).json({ error: "Something went wrong" });
  }
}
