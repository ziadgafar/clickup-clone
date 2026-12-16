import { useState, useEffect } from "react";
import { supabase, q } from "../supabase";
import { COLUMN_LABELS } from "./columns";

const when = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function describe({ field, old_value: from, new_value: to }) {
  switch (field) {
    case "created": return "created this task";
    case "created_by": return `set the creator to ${to}`;
    case "assigned_to":
      if (!to) return `unassigned ${from}`;
      return from ? `reassigned this from ${from} to ${to}` : `assigned this to ${to}`;
    case "status": return `moved this from ${COLUMN_LABELS[from] ?? from} to ${COLUMN_LABELS[to] ?? to}`;
    case "priority": return `changed priority from ${from} to ${to}`;
    case "title": return `renamed this from "${from}" to "${to}"`;
    case "archived": return to === "true" ? "archived this task" : "restored this task";
    case "learned": return "edited what was learned";
    default: return `edited the ${field}`;
  }
}

// Rows come from a database trigger (see supabase/010_task_history.sql).
export default function TaskHistory({ taskId }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    q(supabase.from("task_history").select("*").eq("task_id", taskId).order("id", { ascending: false }))
      .then(setRows)
      .catch(() => setFailed(true));
  }, [taskId]);

  // An admin may credit someone else as creator; the newest credit wins.
  const credited = rows?.find((r) => r.field === "created_by")?.new_value;
  const creator = credited ?? rows?.find((r) => r.field === "created")?.actor_name;
  const lastAssign = rows?.find((r) => r.field === "assigned_to");

  return (
    <div>
      <h3 className="text-sm font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-4">
        History
      </h3>
      {failed && <p className="text-sm text-neutral-400">Could not load history.</p>}
      {rows && (
        <>
          <p className="flex flex-wrap gap-x-4 mb-3 text-sm text-neutral-500 dark:text-neutral-400">
            <span><b>Created by:</b> {creator ?? "Unknown"}</span>
            {lastAssign?.new_value && <span><b>Assigned by:</b> {lastAssign.actor_name ?? "Unknown"}</span>}
          </p>
          <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 text-sm text-neutral-600 dark:text-neutral-300">
                <span className="min-w-0 break-words">
                  <b className="text-black dark:text-white">{r.actor_name ?? "Unknown"}</b> {describe(r)}
                </span>
                <time dateTime={r.created_at} className="shrink-0 text-xs text-neutral-400">{when(r.created_at)}</time>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
