import { useState } from "react";
import { Chip, Panel } from "./shared";
import { count, fields, remove, saveManual, useRun } from "./lib";

export function AccountsPanel({ accounts, close, open, reload }) {
  const { busy, run, problem } = useRun();
  return <Panel title="Accounts" sub="Other people here cannot see these" close={close}>
  {accounts.length ? <ul className="list">{accounts.map(a => <li key={a.id} className="between">
    <div><strong>{a.label}</strong> {a.error ? <Chip kind="bad">Not loading</Chip> : a.warnings.length ? <Chip kind="warn">Gaps</Chip> : <Chip kind="ok">Connected</Chip>}<div className="muted small">{a.email}, {a.method}</div></div>
    <div className="actions"><button className="btn" onClick={() => open({ at: "account", id: a.id })}>Edit</button>
    <button className="btn" disabled={busy} onClick={() => {
          if (confirm(`Remove ${a.label}? Its token is deleted here. To cancel the token itself, also delete it in Supabase.`))
            void run(async () => { await remove("supabase_accounts", a.id); await reload(); });
        }}>Remove</button></div></li>)}</ul> : <p className="muted">No accounts connected yet.</p>}
  {problem}
  <p style={{ marginTop: 16 }}><button className="btn primary" onClick={() => open({ at: "account" })}>Connect another email</button></p>
  </Panel>;
}
const METHODS = ["Email", "GitHub", "Google", "SSO"];
export function AccountPanel({ account: a, close, save, start }) {
  const { busy, run, problem } = useRun(), [cli, setCli] = useState(null), [quick, setQuick] = useState(false);
  const method = <label>How you log in to Supabase with it<select name="method" defaultValue={a?.method}>{METHODS.map(m => <option key={m}>{m}</option>)}</select></label>;
  const pick = (on) => { setQuick(on); if (on && !cli)
    void run(async () => setCli(await start())); };
  return <Panel title={a ? `Edit ${a.label}` : "Connect a Supabase email"} sub={a ? a.email : "Do this once for each email you use on Supabase"} close={close}>
  <div className="seg" role="group" aria-label="How to connect"><button aria-pressed={!quick} onClick={() => pick(false)}>Read-only token</button><button aria-pressed={quick} onClick={() => pick(true)}>CLI login (faster)</button></div>
  <p className="muted small" style={{ margin: "10px 0 18px" }}>{quick ? "About a minute. No permissions to choose, but it gives full access." : "Safer. You choose what this dashboard can read. Takes a few minutes."}</p>
  {quick ? <form key="cli" onSubmit={e => { e.preventDefault(); const f = fields(e.currentTarget); void run(() => save({ ...f, email: a?.email, id: a?.id, ticket: cli?.ticket })); }}>
    <p className="note" style={{ marginTop: 0 }}><strong>This creates a token with full access to your Supabase account.</strong> This dashboard only reads with it, but the token itself could also change or delete projects. Supabase will call it a CLI login. You can delete the token at any time from your <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">Supabase tokens page</a>.</p>
    <h3>1. Log in to Supabase</h3>
    <p>The account that is logged in to Supabase is the one that gets connected{a ? <>, so it must be <strong>{a.email}</strong></> : ""}. For another email, log out there first, or open the link in a private window.</p>
    <div>{cli ? <a className="btn link" href={cli.url} target="_blank" rel="noreferrer">Open the Supabase login</a> : <button className="btn" type="button" disabled={busy} onClick={() => pick(true)}>{busy ? "Preparing the link" : "Try again"}</button>}</div>
    <h3>2. Enter the code it shows</h3>
    <label>Code<input name="code" required maxLength={40} autoComplete="off" spellCheck={false}/></label>
    {method}
    <label>Short name for it (optional)<input name="label" maxLength={200} placeholder="Work" defaultValue={a?.label}/></label>
    <div><button className="btn primary" disabled={busy || !cli}>{busy && cli ? "Checking" : "Connect"}</button></div>
    {problem}
  </form> : <form key="token" onSubmit={e => { e.preventDefault(); const f = fields(e.currentTarget); void run(() => save({ ...f, id: a?.id })); }}>
    <h3>1. Which email?</h3>
    <label>Email on this Supabase account<input name="email" type="email" required maxLength={100} defaultValue={a?.email}/></label>
    {method}
    <label>Short name for it<input name="label" required maxLength={200} placeholder="Work" defaultValue={a?.label}/></label>
    <h3>2. {a ? "Create a new token, only if the old one stopped working" : "Create a token"}</h3>
    <p>Open the token page and <strong>check that Supabase is logged in with the email above</strong>. If it shows another email, log out there first, or open the page in a private window.</p>
    <div><a className="btn link" href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">Open the Supabase token page</a></div>
    <ol>
    <li>Create a new scoped token and choose when it expires.</li>
    <li>Select every organization and project you want to see.</li>
    <li>Set these permissions to <strong>Read only</strong>:<br />Organizations, Projects (account-wide), Organization settings, Organization members, Organization projects, Project settings, Advisors, Backups, Usage analytics, Disk config, Add-ons, Edge Functions, Storage, Migrations, Auth config.</li>
    <li>Leave <strong>Database</strong> off. It allows reading every customer record and is only needed for totals.</li>
    <li>Copy the token. Supabase shows it only once.</li>
    </ol>
    <h3>3. Paste the token</h3>
    <label>{a ? "New token (leave empty to keep the current one)" : "Token"}<input name="token" type="password" autoComplete="off" spellCheck={false} required={!a} placeholder="sbp_"/></label>
    <p className="muted small">It is encrypted before it is stored. Never send a token to anyone, including your admin.</p>
    <div><button className="btn primary" disabled={busy}>{busy ? "Checking" : a ? "Save" : "Check and connect"}</button></div>
    {problem}
  </form>}
  </Panel>;
}
export function ConnectedPanel({ account: a, projects, close, another }) {
  return <Panel title={`${a?.email} is connected`} sub={`Found ${count(projects.length, "project")} in ${count(new Set(projects.map(p => p.org)).size, "organization")}`} close={close}>
  {a?.warnings.length ? <p className="note">Some details are missing. {a.warnings.join(". ")}</p> : null}
  <p style={{ margin: "16px 0" }}>Do you use another email on Supabase? Check old work, client and GitHub emails, then connect each one.</p>
  <div className="actions"><button className="btn primary" onClick={another}>Connect another email</button><button className="btn" onClick={close}>No, show my projects</button></div>
  </Panel>;
}
export function ManualPanel({ entry: m, close, reload }) {
  const { busy, run, problem } = useRun();
  const input = (name, label) => <label>{label}<input name={name} maxLength={200} required={name === "name"} defaultValue={m?.[name]}/></label>;
  return <Panel title={m ? m.name : "Add a project by hand"} sub="For projects your accounts cannot see" close={close}>
  <form onSubmit={e => { e.preventDefault(); const f = fields(e.currentTarget); void run(async () => { await saveManual({ id: m?.id, name: f.name, client: f.client, owner: f.owner, login: f.login, purpose: f.purpose }); await reload(); close(); }); }}>
    {input("name", "Project name")}{input("client", "Client")}{input("owner", "Who owns it")}{input("login", "Which account logs in")}
    <label>Notes<textarea name="purpose" maxLength={2000} defaultValue={m?.purpose}/></label>
    <p className="muted small">Do not save passwords here. Notes are not encrypted.</p>
    <div className="actions"><button className="btn primary" disabled={busy}>Save</button>
    {m && <button type="button" className="btn" disabled={busy} onClick={() => { if (confirm("Remove this entry?"))
    void run(async () => { await remove("supabase_manual", m.id); await reload(); close(); }); }}>Remove</button>}</div>
    {problem}
  </form>
  </Panel>;
}
