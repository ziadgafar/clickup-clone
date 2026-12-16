import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase, q } from "../supabase";
import { likeAnywhere } from "../like";
import Avatar from "./Avatar";
import ProjectIcon from "./ProjectIcon";
import { COLUMN_LABELS, COLUMN_DOTS } from "./columns";

// Ctrl+K: find any task in any project by title or description.
export default function TaskSearch({ onClose }) {
  const navigate = useNavigate();
  const dialog = useRef(null);
  const [term, setTerm] = useState("");
  const [found, setFound] = useState(null); // { term, rows } or { term, error }
  const [active, setActive] = useState(0);
  const text = term.trim();

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  useEffect(() => {
    if (!text) return;
    let stale = false;
    const timer = setTimeout(() => {
      const has = likeAnywhere(text);
      q(
        supabase
          .from("tasks")
          .select("id, title, status, archived, project_id, project:projects(name, icon), assignee:profiles!tasks_assigned_to_fkey(name, profile_picture)")
          .or(`title.ilike.${has},description.ilike.${has}`)
          .order("id", { ascending: false })
          .limit(50),
      )
        .then((rows) => {
          if (stale) return;
          const inTitle = (t) => t.title.toLowerCase().includes(text.toLowerCase());
          setFound({ term: text, rows: rows.sort((a, b) => inTitle(b) - inTitle(a) || a.archived - b.archived) });
          setActive(0);
        })
        .catch(() => !stale && setFound({ term: text, error: true, rows: [] }));
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  const rows = text && found ? found.rows : [];

  const open = (t) => {
    navigate(`/projects/${t.project_id}?task=${t.id}`);
    onClose();
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && rows[active] && found.term === text) open(rows[active]);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !rows.length) return;
    e.preventDefault();
    const next = (active + step + rows.length) % rows.length;
    setActive(next);
    document.getElementById(`found-${next}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      aria-label="Search tasks"
      className="m-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white dark:bg-neutral-800 shadow-xl backdrop:bg-black/50"
    >
      <div className="p-3">
        <input
          autoFocus
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search all tasks..."
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls="found"
          aria-activedescendant={rows.length ? `found-${active}` : undefined}
          className="w-full px-3 py-2 bg-transparent text-black dark:text-white focus:outline-none"
        />
        {text && found?.term === text && !rows.length && (
          <p className="px-3 py-4 text-sm text-neutral-400">{found.error ? "Search failed. Try again." : "No tasks found."}</p>
        )}
        {rows.length > 0 && (
          <ul id="found" role="listbox" className="mt-2 pt-2 max-h-[50vh] overflow-y-auto border-t border-neutral-200 dark:border-neutral-700">
            {rows.map((t, i) => (
              <li
                key={t.id}
                id={`found-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => open(t)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer ${i === active ? "bg-neutral-100 dark:bg-neutral-700" : ""}`}
              >
                <ProjectIcon name={t.project.name} src={t.project.icon} className="w-6 h-6 text-[0.625rem]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-black dark:text-white">{t.title}</span>
                  <span className="flex items-center gap-1.5 text-xs text-neutral-400">
                    {t.project.name} · <span className={`w-2 h-2 rounded-full ${COLUMN_DOTS[t.status]}`} /> {COLUMN_LABELS[t.status]}
                    {t.archived && " · Archived"}
                  </span>
                </span>
                {t.assignee && <Avatar name={t.assignee.name} src={t.assignee.profile_picture} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
