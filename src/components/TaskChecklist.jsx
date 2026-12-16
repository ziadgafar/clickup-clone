import { useState, useEffect, useCallback } from "react";
import { supabase, q } from "../supabase";
import { useLive } from "../live";

export default function TaskChecklist({ taskId }) {
  const [items, setItems] = useState([]);
  const [text, setText] = useState("");

  const load = useCallback(
    () =>
      q(supabase.from("checklist_items").select("id, text, done").eq("task_id", taskId).order("id"))
        .then(setItems)
        .catch(() => {}), // keep what is on screen
    [taskId],
  );
  useEffect(() => {
    load();
  }, [load]);
  useLive(["checklist_items"], load);

  // Show the change at once; reload puts the truth back if the save failed.
  const save = async (next, query) => {
    setItems(next);
    try {
      await q(query);
    } catch (err) {
      alert(err.message || "Failed to update checklist.");
    }
    load();
  };

  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await q(supabase.from("checklist_items").insert({ task_id: taskId, text: text.trim() }));
      setText("");
      load();
    } catch (err) {
      alert(err.message || "Failed to add step.");
    }
  };

  const done = items.filter((i) => i.done).length;

  return (
    <div>
      <h3 className="text-sm font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">
        Checklist {items.length > 0 && `(${done}/${items.length})`}
      </h3>
      {items.length > 0 && (
        <>
          <div className="h-1.5 mb-3 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden" aria-hidden="true">
            <div className="h-full bg-green-400 transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <ul className="flex flex-col mb-3">
            {items.map((i) => (
              <li key={i.id} className="group flex items-start gap-2 py-1">
                <label className="flex flex-1 min-w-0 items-start gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={i.done}
                    onChange={() =>
                      save(
                        items.map((x) => (x.id === i.id ? { ...x, done: !i.done } : x)),
                        supabase.from("checklist_items").update({ done: !i.done }).eq("id", i.id),
                      )
                    }
                    className="mt-0.5 size-4 shrink-0 accent-green-500"
                  />
                  <span className={`min-w-0 break-words ${i.done ? "line-through text-neutral-400" : "text-neutral-700 dark:text-neutral-200"}`}>
                    {i.text}
                  </span>
                </label>
                <button
                  onClick={() => save(items.filter((x) => x.id !== i.id), supabase.from("checklist_items").delete().eq("id", i.id))}
                  aria-label={`Remove ${i.text}`}
                  className="text-xs text-neutral-400 hover:text-red-500 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <form onSubmit={add} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder="Add a step..."
          aria-label="New checklist step"
          className="flex-1 min-w-0 px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-600 bg-transparent dark:text-white focus:outline-none focus:ring-2 focus:ring-black dark:focus:ring-white text-sm"
        />
        <button className="px-4 py-2 text-sm font-bold border border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer">
          Add
        </button>
      </form>
    </div>
  );
}
