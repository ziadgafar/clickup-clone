import { useEffect, useState } from "react";
import { supabase, q } from "../supabase";
import { useAuth } from "../context/AuthContext";
import { summarizeSkills } from "../skills";
import { pillColor } from "../components/columns";

const card = "rounded-2xl p-5 bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800";
const tile = "rounded-xl p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700/60";
const heading = "text-sm font-semibold text-black dark:text-white mb-4";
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

  const stats = [
    ["Skills", s.most_used.length],
    ["Tasks", s.task_count],
    ["Lessons", s.learned.length],
    ["Latest skill", s.newest[0]?.skill ?? "—"],
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-black dark:text-white">What I learned</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Add skills to tasks in the task form or through Claude.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 dark:text-white text-sm"
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <div className="flex h-10 p-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm">
            {[["Mine", true], ["Everyone", false]].map(([label, v]) => (
              <button
                key={label}
                onClick={() => setMine(v)}
                className={`px-3 rounded-md cursor-pointer ${mine === v ? "bg-accent text-black font-semibold" : "text-neutral-500 hover:text-black dark:hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {stats.map(([label, value]) => (
          <div key={label} className={card}>
            <p className="text-xs text-neutral-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-black dark:text-white truncate">{value}</p>
          </div>
        ))}
      </div>

      {!s.most_used.length && !s.learned.length ? (
        <div className={`${card} text-neutral-500 text-sm`}>No skills recorded yet for these tasks.</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          <section className={`${card} lg:col-span-2`}>
            <h2 className={heading}>Most used</h2>
            <ul className="flex flex-col gap-3">
              {s.most_used.slice(0, 12).map((k) => (
                <li key={k.skill} title={k.tasks.join("\n")} className="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="font-medium text-black dark:text-white truncate">{k.skill}</span>
                  <div className="h-2 rounded-full bg-neutral-200 dark:bg-neutral-800">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(k.count / top) * 100}%` }} />
                  </div>
                  <span className="text-neutral-500 tabular-nums">{k.count}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <h2 className={heading}>All skills</h2>
            <div className="flex flex-wrap gap-1.5">
              {s.most_used.map((k) => (
                <span
                  key={k.skill}
                  title={`${k.count} ${k.count === 1 ? "task" : "tasks"}`}
                  style={{ background: pillColor(k.skill) }}
                  className="text-xs font-medium px-2 py-0.5 rounded-md text-neutral-900"
                >
                  {k.skill}
                </span>
              ))}
            </div>
          </section>

          <section className={`${card} lg:col-span-3`}>
            <h2 className={heading}>Newest skills</h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {s.newest.slice(0, 8).map((k) => (
                <div key={k.skill} className={tile}>
                  <span style={{ background: pillColor(k.skill) }} className="text-xs font-medium px-2 py-0.5 rounded-md text-neutral-900">
                    {k.skill}
                  </span>
                  <p className="mt-2 text-sm text-black dark:text-neutral-100 line-clamp-2">{k.tasks[0]}</p>
                  <p className="mt-2 text-xs text-neutral-400">{fmt(k.first_used)}</p>
                </div>
              ))}
            </div>
          </section>

          {s.learned.length > 0 && (
            <section className={`${card} lg:col-span-3`}>
              <h2 className={heading}>Lessons from tasks</h2>
              <div className="grid gap-2.5 md:grid-cols-2">
                {s.learned.map((l) => (
                  <div key={l.task_id} className={tile}>
                    <p className="text-xs text-neutral-400">{fmt(l.date)} · {l.title}</p>
                    <p className="mt-1 text-sm text-black dark:text-neutral-100 whitespace-pre-wrap break-words">{l.learned}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
