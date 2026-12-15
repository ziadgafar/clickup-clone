import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Chip, Skeleton, StatusChip } from "./shared";
import { call, count, fields, message, saveProject, useApp, useRun, when, words } from "./lib";

const num = (n) => n.toLocaleString("en");
const size = (b) => { let i = 0; while (b >= 1024 && i < 4) {
  b /= 1024;
  i++;
} return `${b.toFixed(i && b < 100 ? 1 : 0)} ${["B", "KB", "MB", "GB", "TB"][i]}`; };
const Facts = ({ rows }) => <dl>{rows.map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
function part(s, f) {
  return !s ? <span className="loading" role="status" aria-label="Loading"><Skeleton w={150}/></span> : s.error !== undefined ? <span className="muted">{message(new Error(s.error))}</span> : f(s.value);
}
const list = (items, f, none) => items.length ? <ul className="list">{items.map((i, n) => <li key={n}>{f(i)}</li>)}</ul> : <p className="muted">{none}</p>;
const Block = ({ title, children }) => <section className="card block"><h2>{title}</h2>{children}</section>;
const Members = ({ members }) => members
  ? <>{list(members, m => <div className="between"><div><strong>{m.name || m.email}</strong><div className="muted small">{m.email}</div></div><div>{m.role} <Chip kind={m.mfa ? "ok" : "warn"}>{m.mfa ? "MFA on" : "MFA off"}</Chip></div></div>, "No members returned.")}</>
  : <p className="muted">The member list could not be loaded with this token.</p>;
const LEVEL = { ERROR: ["bad", "error"], WARN: ["warn", "warning"], INFO: ["plain", "suggestion"] }, levels = Object.keys(LEVEL);
const of = (l) => (l.level in LEVEL ? l.level : "INFO");
const Counts = ({ lints }) => lints.length ? <span className="chips">{levels.map(k => [k, lints.filter(l => of(l) === k).length]).filter(([, n]) => n).map(([k, n]) => <Chip key={k} kind={LEVEL[k][0]}>{count(n, LEVEL[k][1])}</Chip>)}</span> : <span>None</span>;
// The same warning repeats for many tables, so each kind is one line that opens to the list.
function Lints({ lints }) {
  const kinds = [...Map.groupBy(lints, l => l.title)].sort(([, a], [, b]) => levels.indexOf(of(a[0])) - levels.indexOf(of(b[0])) || b.length - a.length);
  return <>{list(kinds, ([title, all]) => <details><summary><Chip kind={LEVEL[of(all[0])][0]}>{all.length}</Chip> {title}</summary><ul className="plainlist">{all.map((l, i) => <li key={i}>{l.detail}</li>)}</ul></details>, "No warnings.")}</>;
}
export function ProjectPage({ id }) {
  const { state } = useApp(), p = state.projects.find(x => x.ref === id);
  if (!p)
    return <div className="card empty"><h2>We could not find this project</h2><p className="muted">It may have been deleted, or the account that can see it is not connected.</p><Link className="btn primary link" to="/databases">Back to databases</Link></div>;
  return <ProjectDetails project={p} full/>;
}
export function ProjectDetails({ project: p, full = false }) {
  const { byId, info: all, reload } = useApp(), info = all.get(p.ref), login = byId.get(p.logins[0].account), on = !!info?.totals;
  const save = async (row) => { await saveProject(row); await reload(); }, { busy, run, problem } = useRun();
  const [d, setD] = useState({}), [t, setT] = useState({}), [saved, setSaved] = useState(false), [failed, setFailed] = useState("");
  useEffect(() => { let live = true; call("details", { ref: p.ref }).then(v => live && setD(v), e => live && setFailed(message(e))); return () => { live = false; }; }, [p.ref]);
  useEffect(() => {
    if (!on || !full) return;
    let live = true;
    call("totals", { ref: p.ref }).then(v => live && setT(v), e => live && setFailed(message(e)));
    return () => { live = false; };
  }, [on, full, p.ref]);
  return <>
  <div className="login">
    <div><div className="muted small">Log in with {login?.method}</div><strong>{login?.email}</strong><div className="small">Your role: {p.logins[0].role ?? "Unknown"}</div></div>
    <div className="actions">{!full && <Link className="btn primary link" to={`/databases/${p.ref}`}>View full details</Link>}
    <a className={full ? "btn primary link" : "btn link"} href={`https://supabase.com/dashboard/project/${p.ref}`} target="_blank" rel="noreferrer">Open in Supabase</a></div>
  </div>
  {failed && <p className="note bad" role="alert">{failed}</p>}{problem}
  <div className="blocks">
    <Block title="Overview"><Facts rows={[
      ["Organization", p.orgName], ["Plan", p.plan ? words(p.plan) : "Unknown"], ["Region", p.region], ["Created", when(p.created)], ["Postgres", p.postgres ?? "Unknown"], ["Compute", p.compute ? words(p.compute) : "Unknown"],
      ["Disk used", part(d.disk, v => `${size(v.used)} of ${size(v.size)}`)], ["API requests", part(d.requests, num)],
      ["Last backup", part(d.backups, v => when(v.last) + (v.pitr ? " (point-in-time on)" : ""))], ["Paid add-ons", part(d.addons, v => v.join(", ") || "None")],
      ...(full ? [] : [["Security", part(d.security, v => <Counts lints={v}/>)], ["Performance", part(d.performance, v => <Counts lints={v}/>)]]),
      ["All logins with access", p.logins.map(l => <div key={l.account}>{byId.get(l.account)?.email} ({l.role ?? "role unknown"})</div>)],
    ]}/></Block>
    <Block title="People"><Members members={p.members}/></Block>
    <Block title="Notes"><form onChange={() => setSaved(false)} onSubmit={e => { e.preventDefault(); const f = fields(e.currentTarget); void run(async () => { await save({ ref: p.ref, client: f.client, purpose: f.purpose }); setSaved(true); }); }}>
    <label>Client<input name="client" maxLength={200} defaultValue={info?.client}/></label>
    <label>What it is for<textarea name="purpose" maxLength={2000} defaultValue={info?.purpose}/></label>
    <p className="muted small">Do not save passwords here. Notes are not encrypted.</p>
    <div><button className="btn primary" disabled={busy}>Save notes</button> {saved && <span className="muted" role="status">Saved</span>}</div>
    </form></Block>
    {full && <><Block title="Services">{part(d.health, v => list(v, s => <div className="between"><span>{words(s.name)}</span><Chip kind={s.status === "ACTIVE_HEALTHY" ? "ok" : s.status === "UNHEALTHY" ? "bad" : "warn"}>{s.status === "ACTIVE_HEALTHY" ? "Healthy" : words(s.status)}</Chip></div>, "No services reported."))}</Block>
    <Block title="Security warnings">{part(d.security, v => <Lints lints={v}/>)}</Block>
    <Block title="Performance warnings">{part(d.performance, v => <Lints lints={v}/>)}</Block>
    <Block title="Sign-in settings">{part(d.auth, v => <Facts rows={[["New sign-ups", v.signup ? "Allowed" : "Closed"], ["Providers", v.providers.join(", ") || "None"], ["Minimum password", v.minPassword ?? "Not set"], ["Leaked password check", v.leaked ? "On" : "Off"], ["Authenticator app", v.mfa ? "On" : "Off"]]}/>)}</Block>
    <Block title="Edge functions">{part(d.functions, v => list(v, f => <div className="between"><span>{f.name}</span><span>{!f.jwt && <Chip kind="warn">No JWT check</Chip>} <Chip kind={f.status === "ACTIVE" ? "ok" : "warn"}>{words(f.status)}</Chip></span></div>, "No edge functions."))}</Block>
    <Block title="Storage buckets">{part(d.buckets, v => list(v, b => <div className="between"><span>{b.name}</span><Chip kind={b.public ? "warn" : "ok"}>{b.public ? "Public" : "Private"}</Chip></div>, "No buckets."))}</Block>
    <Block title="Migrations">{part(d.migrations, v => <p>{num(v.count)} applied{v.last ? `, latest ${v.last}` : ""}</p>)}</Block>
    <Block title="Data totals">{!on ? <>
    <p>Totals are off for this project.</p>
    <p className="muted" style={{ margin: "6px 0 16px" }}>Turning them on shows table names, columns, estimated rows, registered users and stored files. It needs the Database read permission on your token. That permission can also read every row in the database, so ask the client first if this is their project.</p>
    <button className="btn" disabled={busy} onClick={() => run(() => save({ ref: p.ref, totals: true }))}>Turn on totals for this project</button>
    </> : <>
    <Facts rows={[["Database size", part(t.size, size)], ["Registered users", part(t.users, num)], ["Stored files", part(t.files, num)]]}/>
    <h3>Tables</h3>
    {part(t.tables, v => list(v, x => <details><summary>{x.schema}.{x.name} <span className="muted">about {num(x.rows)} rows</span></summary><p className="muted small">{x.columns.join(", ")}</p></details>, "No tables."))}
    <p style={{ marginTop: 16 }}><button className="btn" disabled={busy} onClick={() => run(() => save({ ref: p.ref, totals: false }))}>Turn off totals</button></p>
    </>}</Block></>}
  </div>
  </>;
}
