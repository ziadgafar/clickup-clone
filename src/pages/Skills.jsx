import { useEffect, useState } from "react";
import { supabase, q } from "../supabase";
import { useAuth } from "../context/AuthContext";
import { summarizeSkills } from "../skills";

const card = "bg-white dark:bg-neutral-800 rounded-2xl p-6 shadow-sm";
const heading = "text-xs font-bold uppercase tracking-wider text-neutral-500 mb-4";
const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

// What I learned: skills summary across tasks, filterable by project and by me.
export default function Skills() {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState(null);
  const [projectId, setProjectId] = useState("");
  const [mine, setMine] = useState(true);

  useEffect(() => {
    q(supabase.from("projects").select("id, name").order("name")).then(setProjects).catch(() => {});
    q(supabase.from("tasks").select("id, title, skills, learned, created_at, project_id, assigned_to"))
      .then(setTasks)
      .catch(() => setTasks([]));
  }, []);

  if (!tasks) return null;
  const shown = tasks.filter(
    (t) => (!projectId || String(t.project_id) === projectId) && (!mine || t.assigned_to === user.id),
  );
  const s = summarizeSkills(shown);
  const top = s.most_used[0]?.count || 1;

  return (
    <div>
      <h1 className="text-3xl font-black text-black dark:text-white">What I learned</h1>
      <p className="text-neutral-500 dark:text-neutral-400 mt-1 mb-6">
        {s.most_used.length} skills across {s.task_count} tasks. Add skills to tasks in the task form or through Claude.
      </p>

      <div className="flex flex-wrap items-center gap-4 mb-6">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-800 dark:text-white text-sm"
        >
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 cursor-pointer">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          Only my tasks
        </label>
      </div>

      {!s.most_used.length && !s.learned.length ? (
        <div className={`${card} text-neutral-500 text-sm`}>No skills recorded yet for these tasks.</div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className={card}>
            <h2 className={heading}>Most used</h2>
            <ul className="flex flex-col gap-3">
              {s.most_used.slice(0, 15).map((k) => (
                <li key={k.skill} title={k.tasks.join("\n")}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-bold text-black dark:text-white">{k.skill}</span>
                    <span className="text-neutral-500">{k.count} {k.count === 1 ? "task" : "tasks"}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-700">
                    <div className="h-full rounded-full bg-black dark:bg-white" style={{ width: `${(k.count / top) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <h2 className={heading}>Newest skills</h2>
            <ul className="flex flex-col divide-y divide-neutral-100 dark:divide-neutral-700">
              {s.newest.slice(0, 15).map((k) => (
                <li key={k.skill} className="flex justify-between gap-4 py-2 text-sm">
                  <span className="font-bold text-black dark:text-white">{k.skill}</span>
                  <span className="text-neutral-500 text-right">
                    first used {fmt(k.first_used)} · {k.tasks[0]}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {s.learned.length > 0 && (
            <section className={`${card} lg:col-span-2`}>
              <h2 className={heading}>Lessons from tasks</h2>
              <ul className="flex flex-col gap-4">
                {s.learned.map((l) => (
                  <li key={l.task_id}>
                    <p className="text-xs text-neutral-500">
                      {fmt(l.date)} · {l.title}
                    </p>
                    <p className="text-sm text-black dark:text-white whitespace-pre-wrap break-words">{l.learned}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
