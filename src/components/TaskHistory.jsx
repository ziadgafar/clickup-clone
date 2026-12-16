import { useState, useEffect, useCallback } from "react";
import { supabase, q } from "../supabase";
import { useLive } from "../live";
import Avatar from "./Avatar";
import { COLUMN_LABELS, COLUMN_DOTS } from "./columns";

const when = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

const PRIORITY_DOTS = { low: "bg-green-400", medium: "bg-yellow-400", high: "bg-red-400" };

function Chip({ dot, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200">
      <span className={`w-2 h-2 rounded-full ${dot ?? "bg-neutral-400"}`} />
      {children}
    </span>
  );
}

const Status = ({ value }) => <Chip dot={COLUMN_DOTS[value]}>{COLUMN_LABELS[value] ?? value}</Chip>;
const Priority = ({ value }) => <Chip dot={PRIORITY_DOTS[value]}><span className="capitalize">{value}</span></Chip>;
const Arrow = () => <span role="img" aria-label="to" className="text-neutral-400">→</span>;

function Person({ name, pictures }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-bold text-black dark:text-white">
      <Avatar name={name} src={pictures[name]} className="w-5 h-5 text-[0.5625rem]" />
      {name}
    </span>
  );
}

const Step = ({ text, children }) => <span className="min-w-0 break-words">{children} &ldquo;{text}&rdquo;</span>;

function Action({ row: { field, old_value: from, new_value: to }, pictures }) {
  switch (field) {
    case "created": return "created this task";
    case "created_by": return <>set the creator to <Person name={to} pictures={pictures} /></>;
    case "assigned_to":
      if (!to) return <>unassigned <Person name={from} pictures={pictures} /></>;
      if (!from) return <>assigned <Person name={to} pictures={pictures} /></>;
      return <>reassigned <Person name={from} pictures={pictures} /> <Arrow /> <Person name={to} pictures={pictures} /></>;
    case "status": return <>moved <Status value={from} /> <Arrow /> <Status value={to} /></>;
    case "priority": return <>changed priority <Priority value={from} /> <Arrow /> <Priority value={to} /></>;
    case "title": return <span className="min-w-0 break-words">renamed this from &ldquo;{from}&rdquo; to &ldquo;{to}&rdquo;</span>;
    case "archived": return to === "true" ? "archived this task" : "restored this task";
    case "checklist_added": return <Step text={to}>added step</Step>;
    case "checklist_done": return <Step text={to}>ticked</Step>;
    case "checklist_reopened": return <Step text={to}>unticked</Step>;
    case "checklist_removed": return <Step text={to}>removed step</Step>;
    case "learned": return "edited what was learned";
    default: return `edited the ${field}`;
  }
}

// Rows come from a database trigger (see supabase/010_task_history.sql).
export default function TaskHistory({ taskId, users }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      q(supabase.from("task_history").select("*").eq("task_id", taskId).order("created_at", { ascending: false }).order("id", { ascending: false }))
        .then((r) => {
          setRows(r);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    [taskId],
  );
  useEffect(() => {
    load();
  }, [load]);
  useLive(["task_history"], load);

  // ponytail: pictures matched by name, since history stores names. Renamed or deleted members show initials;
  // two members with the same name would share a picture. Store the person's id in task_history if that matters.
  const pictures = Object.fromEntries(users.map((u) => [u.name, u.profile_picture]));

  // An admin may credit someone else as creator; the newest credit wins.
  const credited = rows?.find((r) => r.field === "created_by")?.new_value;
  const creator = credited ?? rows?.find((r) => r.field === "created")?.actor_name;
  const lastAssign = rows?.find((r) => r.field === "assigned_to");

  return (
    <div>
      <h3 className="text-sm font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-4">
        History
      </h3>
      {failed && !rows && <p className="text-sm text-neutral-400">Could not load history.</p>}
      {rows && (
        <>
          <div className="flex flex-wrap gap-x-6 gap-y-2 mb-4 text-sm text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-2">Created by <Person name={creator ?? "Unknown"} pictures={pictures} /></span>
            {lastAssign?.new_value && (
              <span className="inline-flex items-center gap-2">Assigned by <Person name={lastAssign.actor_name ?? "Unknown"} pictures={pictures} /></span>
            )}
          </div>
          <ol className="max-h-80 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id} className="group relative flex gap-3 pb-4 last:pb-0">
                <span aria-hidden="true" className="absolute left-3.5 top-7 bottom-0 w-px bg-neutral-200 dark:bg-neutral-700 group-last:hidden" />
                <Avatar name={r.actor_name ?? "Unknown"} src={pictures[r.actor_name]} className="w-7 h-7 text-[0.6875rem]" />
                <div className="min-w-0 pt-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-neutral-600 dark:text-neutral-300">
                    <b className="text-black dark:text-white">{r.actor_name ?? "Unknown"}</b>
                    <Action row={r} pictures={pictures} />
                  </div>
                  <time dateTime={r.created_at} className="text-xs text-neutral-400">{when(r.created_at)}</time>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
