import { useEffect, useRef, useState, Fragment } from "react";
import { Chip, StatusChip } from "./shared";
import { group, STATUS, useApp, words } from "./lib";
import { ProjectDetails } from "./project";
const Cubes = () => <span className="cubes" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
  <path d="M12 2.5 16 4.7v4.6L12 11.500 8 9.300V4.700zM8 4.700l4 2.200 4-2.200M12 6.900v4.600M7 12.500l4 2.200v4.600l-4 2.200-4-2.200v-4.600zM3 14.700l4 2.200 4-2.200M7 16.900v4.600M17 12.500l4 2.200v4.600l-4 2.200-4-2.200v-4.600zM13 14.700l4 2.200 4-2.200M17 16.900v4.600"/></svg></span>;
const Arrow = () => <svg className="arrow" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;
const Tile = ({ name, line, owners, login, chip, arrow }) => <>
  <span className="tilehead"><Cubes /><span className="tiletext"><strong title={name}>{name}</strong><span className="muted" title={line}>{line}</span></span>{chip}{arrow && <Arrow />}</span>
  <span className="who">
  <span className="muted">{owners.length > 1 ? "Owners" : "Owner"}</span><span className="mails">{owners.map(o => <span key={o} title={o}>{o}</span>)}</span>
  <span className="muted">Log in</span><span className="mails"><span title={login}>{login}</span></span>
  </span></>;
export function Home() {
  const { state, mine, byId, info, setView } = useApp();
  const [q, setQ] = useState(""), [acc, setAcc] = useState(""), [filter, setFilter] = useState(""), [open, setOpen] = useState("");
  const text = q.trim().toLowerCase(), hit = (...v) => v.join(" ").toLowerCase().includes(text);
  const login = (p) => byId.get(p.logins[0].account)?.email ?? "Unknown";
  // If the member list is hidden but your own role is Owner, your login is the owner.
  const owners = (p) => { const o = p.members?.filter(m => m.role === "Owner").map(m => m.email || m.name) ?? []; return o.length ? o : [p.logins[0].role === "Owner" ? login(p) : "Not visible to your account"]; };
  const projects = state.projects.filter(p => (!acc || p.logins.some(l => l.account === acc)) && (!filter || group(p.status) === filter)
    && hit(p.name, p.ref, p.orgName, owners(p).join(" "), p.members?.map(m => m.name).join(" "), p.logins.map(l => byId.get(l.account)?.email).join(" "), info.get(p.ref)?.client, info.get(p.ref)?.purpose));
  const manual = acc || (filter && filter !== "manual") ? [] : mine.manual.filter(m => hit(m.name, m.client, m.owner, m.login, m.purpose));
  if (!state.accounts.length && !mine.manual.length)
    return <div className="card empty"><h2>See all your Supabase projects in one place</h2>
  <p className="muted">List every email you use on Supabase, then connect them one at a time. Nobody else on the team can see what you connect, including admins.</p>
  <button className="btn primary" onClick={() => setView({ at: "account" })}>Connect my first email</button></div>;
  return <>
  <div className="tools">
    <input type="search" placeholder="Search project, owner or client" aria-label="Search" value={q} onChange={e => setQ(e.target.value)}/>
    <select aria-label="Login account" value={acc} onChange={e => setAcc(e.target.value)}><option value="">All accounts</option>{state.accounts.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
    <div className="seg" role="group" aria-label="Status">{[["", "All"], ...Object.entries(STATUS)].map(([k, l]) => <button key={k} aria-pressed={k === filter} onClick={() => setFilter(k)}>{l}</button>)}</div>
  </div>
  <div className="grid" id="cards">
    {projects.map(p => <Fragment key={p.ref}>
    <button className="tile" aria-expanded={open === p.ref} onClick={() => setOpen(open === p.ref ? "" : p.ref)}>
      <Tile name={p.name + (p.branch ? " (branch)" : "")} line={[p.plan ? `${words(p.plan)} Plan` : "Plan unknown", info.get(p.ref)?.client || p.orgName].join(" · ")} owners={owners(p)} login={login(p)} chip={<StatusChip status={p.status}/>} arrow/>
    </button>
    {open === p.ref && <Expanded name={p.name}><ProjectDetails project={p}/></Expanded>}
    </Fragment>)}
    {manual.map(m => <button key={m.id} className="tile" onClick={() => setView({ at: "manual", entry: m })}><Tile name={m.name} line={m.client || "No client recorded"} owners={[m.owner || "Not recorded"]} login={m.login || "Not recorded"} chip={<Chip kind="plain">By hand</Chip>}/></button>)}
  </div>
  {!projects.length && !manual.length && <p className="muted">Nothing matches these filters.</p>}
  </>;
}
// Opens under its card, across the full width.
function Expanded({ name, children }) {
  const box = useRef(null);
  useEffect(() => { box.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, []);
  return <section className="expand" ref={box} aria-label={`${name} details`}>{children}</section>;
}
