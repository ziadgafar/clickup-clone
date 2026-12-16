import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase, q, uploadIcon, imagesOnly } from "../supabase";
import { useLive } from "../live";
import { useAuth } from "../context/AuthContext";
import KanbanBoard from "../components/KanbanBoard";
import AssigneePicker from "../components/AssigneePicker";
import TaskDetailModal from "../components/TaskDetailModal";
import CreateTaskModal from "../components/CreateTaskModal";
import EditProjectModal from "../components/EditProjectModal";
import Skills from "./Skills";
import ProjectIcon from "../components/ProjectIcon";

const TABS = [
  ["overview", "Overview", "M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z"],
  ["board", "Board", "M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125Z"],
];

// One page for everything: /projects shows tasks across all projects,
// /projects/:id narrows to one project.
export default function Tasks() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [people, setPeople] = useState([]); // [{ name, profile_picture }]
  const [tasks, setTasks] = useState([]);
  const [archived, setArchived] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // "task" | "edit"
  const [showArchived, setShowArchived] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // filters live in the URL so they survive switching projects and can be linked to
  const [params, setParams] = useSearchParams();
  const assignee = params.get("assignee") ?? user.name; // default: my tasks
  const created = params.get("created") || "";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  const view = params.get("view") || "board";
  const filtered = assignee !== user.name || !!created;
  const setParam = (key) => (e) => {
    const next = new URLSearchParams(params);
    next.set(key, e.target?.value ?? e);
    setParams(next, { replace: true });
  };

  // The open task is in the URL too, so search and shared links can open it.
  const openTask = [...tasks, ...archived].find((t) => String(t.id) === params.get("task"));
  const setOpenTask = (taskId) => {
    const next = new URLSearchParams(params);
    if (taskId) next.set("task", taskId);
    else next.delete("task");
    setParams(next, { replace: !taskId });
  };

  const [search, setSearch] = useState("");
  const searchBox = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      // code, not key: also works on an Arabic keyboard layout
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== "KeyK" || !searchBox.current) return;
      e.preventDefault();
      searchBox.current.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const project = projects.find((p) => String(p.id) === id);
  const canManage = user.role === "admin" || user.role === "manager";

  const fetchProjects = () =>
    q(supabase.from("projects").select("*").order("name"))
      .then(setProjects)
      .catch(() => setProjects([]));

  const lastFetch = useRef(0);
  const fetchTasks = async () => {
    const mine = ++lastFetch.current;
    try {
      let query = supabase
        .from("tasks")
        .select(
          "*, assignee:profiles!tasks_assigned_to_fkey(name, profile_picture), tags(id, name), checklist:checklist_items(done), project:projects(name)",
        )
        .order("id");
      if (id) query = query.eq("project_id", id);
      const rows = (await q(query)).map((t) => ({
        ...t,
        assignee: t.assignee?.name,
        assignee_picture: t.assignee?.profile_picture,
        project: id ? null : t.project?.name, // label cards only when mixing projects
      }));
      if (mine !== lastFetch.current) return; // a newer fetch is on its way
      setTasks(rows.filter((t) => !t.archived));
      setArchived(rows.filter((t) => t.archived));
    } catch {
      // Keep the board through a failed live refresh, but never show another project's tasks.
      if (id) setTasks((all) => all.filter((t) => String(t.project_id) === id));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
    window.addEventListener("projects-changed", fetchProjects); // created from the sidebar
    q(supabase.from("profiles").select("name, profile_picture").eq("approved", true).order("name"))
      .then(setPeople)
      .catch(() => {});
    return () => window.removeEventListener("projects-changed", fetchProjects);
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [id]);
  useLive(["tasks", "task_tags", "checklist_items"], fetchTasks);

  const changeIcon = async (e) => {
    const [file] = imagesOnly(e.target.files);
    e.target.value = "";
    if (!file) return;
    try {
      const icon = await uploadIcon(`projects/${project.id}/icon.webp`, file);
      await q(supabase.from("projects").update({ icon }).eq("id", project.id));
      await fetchProjects();
      window.dispatchEvent(new Event("projects-changed")); // sidebar tree refetches
    } catch (err) {
      alert(err.message || "Failed to change icon.");
    }
  };

  const deleteProject = async () => {
    if (!window.confirm(`Delete "${project.name}" and all its tasks?`)) return;
    try {
      await q(supabase.from("projects").delete().eq("id", project.id));
      await fetchProjects();
      navigate(`/projects?${params}`);
    } catch {
      alert("Failed to delete project.");
    }
  };

  // created: "" any time, "today", N days, or "custom" with from/to dates (YYYY-MM-DD, local, both inclusive).
  const since = !created
    ? 0
    : created === "today"
      ? new Date().setHours(0, 0, 0, 0)
      : created === "custom"
        ? from ? new Date(`${from}T00:00`).getTime() : 0
        : Date.now() - created * 864e5;
  const until = created === "custom" && to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
  // Every word must appear somewhere in the title, description or tags.
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (t) => {
    const text = [t.title, t.description, ...(t.tags ?? []).map((g) => g.name)].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  };
  // A search covers everyone's tasks, unless a person was picked on purpose ("my tasks" is only the default).
  const person = words.length ? params.get("assignee") : assignee;
  const visible = (t) => {
    const at = new Date(t.created_at).getTime();
    return (!person || (person === "-" ? !t.assignee : t.assignee === person)) && at >= since && at <= until && matches(t);
  };
  const foundArchived = archived.filter(matches);

  const field =
    "px-3 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm flex-1 sm:flex-none";
  const iconBtn =
    "p-1.5 rounded-md text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer";
  const toggle = (on) =>
    `relative flex items-center justify-center w-10 h-10 rounded-lg text-sm border cursor-pointer transition-colors ${
      on
        ? "border-accent text-accent"
        : "border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
    }`;
  const small =
    "text-xs font-bold text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer";

  return (
    <div>
      <div className="mb-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline text-2xl font-medium text-neutral-400 dark:text-neutral-500">Projects /</span>
            {project && (
              <label title="Change project icon" className="cursor-pointer hover:opacity-80">
                <ProjectIcon name={project.name} src={project.icon} className="w-8 h-8 text-xs" />
                <input type="file" accept="image/*" hidden onChange={changeIcon} />
              </label>
            )}
            {/* Big title as text, with an invisible normal-size select on top: the native list uses the select's font. */}
            <div className="relative flex items-center gap-1 min-w-0 text-2xl font-semibold text-black dark:text-white">
              <span className="truncate">{project?.name ?? "All projects"}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4 shrink-0" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            <select
              value={id || ""}
              onChange={(e) =>
                navigate(`/projects${e.target.value ? `/${e.target.value}` : ""}?${params}`)
              }
              aria-label="Project"
              className="absolute inset-0 w-full opacity-0 cursor-pointer text-sm bg-white dark:bg-neutral-900 text-black dark:text-white"
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            </div>
            {project && canManage && (
              <div className="flex items-center ml-1">
                <button onClick={() => setModal("edit")} title="Edit project" aria-label="Edit project" className={iconBtn}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="size-4" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                  </svg>
                </button>
                <button onClick={deleteProject} title="Delete project" aria-label="Delete project" className={`${iconBtn} hover:text-red-500!`}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="size-4" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 mb-6 border-b border-neutral-200 dark:border-neutral-800">
        {TABS.map(([key, label, icon]) => (
          <button
            key={key}
            onClick={() => setParam("view")(key)}
            className={`flex items-center gap-2 pb-3 -mb-px text-sm border-b-2 cursor-pointer transition-colors ${
              view === key
                ? "border-accent text-accent font-semibold"
                : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white"
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="size-5" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
            </svg>
            {label}
          </button>
        ))}

        {/* Filters: collapsed behind a button at the right end of the tab row (board only). */}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3 pb-2">
        {view === "board" && (
          <>
        {showFilters && (
          <>
        <AssigneePicker
          value={assignee}
          onChange={setParam("assignee")}
          people={people.map((p) => p.name)}
          pictures={Object.fromEntries(people.map((p) => [p.name, p.profile_picture]))}
          me={user.name}
          className="flex-1 sm:flex-none sm:w-52"
        />
        <label className="relative flex flex-1 sm:flex-none sm:w-52">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none z-10"
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        <select value={created} onChange={setParam("created")} aria-label="Created" className={`${field} h-10 pl-9 w-full`}>
          <option value="">Created any time</option>
          <option value="today">Created today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="custom">Custom range…</option>
        </select>
        </label>
        {created === "custom" && (
          <div className="flex items-center gap-2">
            <input type="date" value={from} max={to || undefined} onChange={setParam("from")} aria-label="From" className={`${field} h-10 dark:[color-scheme:dark]`} />
            <span className="text-neutral-400 text-sm">to</span>
            <input type="date" value={to} min={from || undefined} onChange={setParam("to")} aria-label="To" className={`${field} h-10 dark:[color-scheme:dark]`} />
          </div>
        )}
        {filtered && (
          <button onClick={() => setParams({ view }, { replace: true })} className={small}>
            Reset
          </button>
        )}
          </>
        )}
        <label className="relative flex flex-1 sm:flex-none sm:w-64">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none"
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z" />
          </svg>
          <input
            ref={searchBox}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setSearch("")}
            placeholder="Search tasks (Ctrl+K)"
            aria-label="Search tasks"
            className={`${field} h-10 pl-9 w-full focus:outline-none focus:border-accent`}
          />
        </label>
        <button
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          aria-label="Filter"
          title="Filter"
          className={toggle(showFilters)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="size-4" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
          </svg>
          {/* dot = a filter other than the default (my tasks, any time) is on while collapsed */}
          {filtered && !showFilters && (
            <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-accent" />
          )}
        </button>
        <button
          onClick={() => setShowArchived((v) => !v)}
          aria-expanded={showArchived}
          aria-label={`Archived tasks (${foundArchived.length})`}
          title={`Archived tasks (${foundArchived.length})`}
          className={toggle(showArchived)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="size-4" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="m20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
          </svg>
        </button>
          </>
        )}
        <button
          onClick={() => setModal("task")}
          className="px-4 h-10 text-sm bg-accent text-white font-bold rounded-lg hover:brightness-95 transition-all cursor-pointer"
        >
          + Create Task
        </button>
      </div>
      </div>

      {view === "overview" ? (
        <>
          {project?.description && (
            <p className="mb-6 max-w-4xl text-sm leading-relaxed whitespace-pre-line text-neutral-600 dark:text-neutral-300">
              {project.description}
            </p>
          )}
          <Skills projectId={id} />
        </>
      ) : (
      <>

      {loading ? (
        <p className="text-neutral-500">Loading...</p>
      ) : (
        <>
        {words.length > 0 && !tasks.some(visible) && (
          <p role="status" className="mb-4 text-sm text-neutral-500">No tasks match &ldquo;{search.trim()}&rdquo;.</p>
        )}
        <KanbanBoard
          tasks={tasks}
          visible={visible}
          onTasksChange={setTasks}
          onOpen={setOpenTask}
        />
        </>
      )}

      {showArchived && (
        <div className="mt-8 bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6">
          <h3 className="text-sm font-black uppercase tracking-wider text-neutral-500 mb-4">
            Archived tasks
          </h3>
          {foundArchived.length === 0 && <p className="text-sm text-neutral-400">{words.length ? "No archived tasks match." : "Nothing archived."}</p>}
          {foundArchived.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between py-2 border-b last:border-0 border-neutral-100 dark:border-neutral-700"
            >
              <span className="text-sm dark:text-white">
                {t.project && <span className="text-neutral-400">{t.project} · </span>}
                {t.title}
              </span>
              <button
                onClick={async () => {
                  await q(supabase.from("tasks").update({ archived: false }).eq("id", t.id));
                  fetchTasks();
                }}
                className={small}
              >
                Restore
              </button>
              <button
                onClick={async () => {
                  if (!window.confirm(`Delete "${t.title}"? This can't be undone.`)) return;
                  await q(supabase.from("tasks").delete().eq("id", t.id));
                  fetchTasks();
                }}
                className={`${small} ml-4 hover:text-red-500!`}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      </>
      )}

      {openTask && (
        <TaskDetailModal
          key={openTask.id}
          task={openTask}
          onClose={() => setOpenTask(null)}
          onUpdated={() => {
            fetchTasks();
            setOpenTask(null);
          }}
        />
      )}
      {modal === "task" && (
        <CreateTaskModal
          onClose={() => setModal(null)}
          onCreated={fetchTasks}
          projectId={id}
          projects={projects}
        />
      )}
      {modal === "edit" && project && (
        <EditProjectModal
          project={project}
          onClose={() => setModal(null)}
          onUpdated={fetchProjects}
        />
      )}
    </div>
  );
}
