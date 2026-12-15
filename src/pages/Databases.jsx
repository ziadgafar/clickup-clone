import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Loading, Skeleton, StatusChip } from "../databases/shared";
import { AppContext, call, count, group, loadMine, message, useRun, when } from "../databases/lib";
import { Home } from "../databases/home";
import { ProjectPage } from "../databases/project";
import { AccountPanel, AccountsPanel, ConnectedPanel, ManualPanel } from "../databases/panels";
import "../databases/databases.css";

// Every Supabase project you can reach, and which email to log in with. Private to each person.
export default function Databases() {
  const { ref } = useParams();
  const [state, setState] = useState(null), [mine, setMine] = useState(null), [view, setView] = useState(null);
  const { busy, run, problem } = useRun();
  const load = async (force = false) => setState(await call("state", { force }));
  const reload = useCallback(async () => setMine(await loadMine()), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => { run(() => Promise.all([load(), reload()])); }, []);
  const close = () => setView(null), accounts = state?.accounts ?? [], byId = new Map(accounts.map((a) => [a.id, a]));
  const project = ref && state?.projects.find((p) => p.ref === ref), notes = project && mine?.projects.find((p) => p.ref === ref);
  const attention = state?.projects.filter((p) => ["bad", "paused"].includes(group(p.status))).length;

  return (
    <div className="sdb">
      <header className="head">
        <div className="title">
          <img src="/databases.svg" alt="" width="27" height="48" />
          <div>
            <h1>{project ? <><Link to="/databases">Databases</Link><span className="muted"> / </span>{project.name}{project.branch ? " (branch)" : ""} <StatusChip status={project.status} /></> : "Databases"}</h1>
            {state && mine
              ? <p className="muted" role="status">{project ? notes?.client || project.orgName : `${count(state.projects.length + mine.manual.length, "project")} across ${count(accounts.length, "account")}, ${attention} need${attention === 1 ? "s" : ""} attention`}</p>
              : <Skeleton w={230} />}
          </div>
        </div>
        <div className="actions">
          <button className="btn icon" disabled={busy} onClick={() => run(() => load(true))} title="Refresh" aria-label={busy ? "Refreshing" : "Refresh"} aria-busy={busy}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.700M4.031 9.865a8.250 8.250 0 0 1 13.803-3.700l3.181 3.182m0-4.991v4.990" /></svg>
          </button>
          <button className="btn" onClick={() => setView({ at: "manual" })}>+ Add by hand</button>
          <button className="btn primary" onClick={() => setView({ at: "accounts" })}>Accounts</button>
        </div>
      </header>
      {problem}
      {accounts.filter((a) => a.error).map((a) => <p className="note bad" key={a.id}><strong>{a.label}</strong> could not refresh: {message(new Error(a.error))}. {a.at ? `Showing its projects from ${when(a.at)}.` : "Its projects are missing below."}</p>)}
      {accounts.filter((a) => !a.error && a.warnings.length).map((a) => <p className="note" key={a.id}><strong>{a.label}</strong> loaded with gaps. {a.warnings.join(". ")}</p>)}
      {state && mine
        ? <AppContext.Provider value={{ state, mine, reload, byId, info: new Map(mine.projects.map((p) => [p.ref, p])), setView }}>{ref ? <ProjectPage key={ref} id={ref} /> : <Home />}</AppContext.Provider>
        : !problem && <Loading />}

      {view?.at === "accounts" && <AccountsPanel accounts={accounts} close={close} open={setView} reload={load} />}
      {view?.at === "account" && <AccountPanel account={view.id ? byId.get(view.id) : undefined} close={close} start={() => call("cliStart")} save={async (body) => {
        const { id } = await call("connect", body);
        await load();
        setView(view.id ? { at: "accounts" } : { at: "connected", id });
      }} />}
      {view?.at === "connected" && state && <ConnectedPanel account={byId.get(view.id)} projects={state.projects.filter((p) => p.logins.some((l) => l.account === view.id))} close={close} another={() => setView({ at: "account" })} />}
      {view?.at === "manual" && <ManualPanel entry={view.entry} close={close} reload={reload} />}
    </div>
  );
}
