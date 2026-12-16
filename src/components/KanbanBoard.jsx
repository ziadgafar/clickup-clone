import { useState } from "react";
import { supabase, q } from "../supabase";
import { DragDropProvider } from "@dnd-kit/react";
import { useDraggable } from "@dnd-kit/react";
import { useDroppable } from "@dnd-kit/react";
import Avatar from "./Avatar";
import { COLUMNS, COLUMN_LABELS, COLUMN_DOTS, pillColor } from "./columns";

function TaskCard({ task, onClick }) {
  const { ref, isDragging } = useDraggable({ id: task.id });

  return (
    <div
      ref={ref}
      onClick={onClick}
      className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700/60 rounded-xl p-3 cursor-grab active:cursor-grabbing hover:border-neutral-300 dark:hover:border-neutral-600 transition-colors"
      style={{ opacity: isDragging ? 0.5 : 1 }}
    >
      {task.project && (
        <p className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1">
          {task.project}
        </p>
      )}
      <p className="text-sm font-medium leading-snug text-black dark:text-neutral-100 mb-3">
        {task.title}
      </p>

      {task.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {task.tags.map((tag) => (
            <span
              key={tag.id}
              style={{ background: pillColor(tag.name) }}
              className="text-[0.6875rem] font-medium px-2 py-0.5 text-neutral-900 rounded-md"
            >
              {tag.name}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 mt-1">
        <span
          title={`Created ${new Date(task.created_at).toLocaleString()}`}
          className="flex items-center gap-1.5 text-xs text-neutral-400"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          {new Date(task.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
        </span>
        {task.checklist?.length > 0 && (
          <span title="Checklist" className="flex items-center gap-1 text-xs text-neutral-400">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="m8 12 3 3 5-6" />
            </svg>
            {task.checklist.filter((i) => i.done).length}/{task.checklist.length}
          </span>
        )}
        {task.assignee && (
          <span className="ml-auto">
            <Avatar name={task.assignee} src={task.assignee_picture} />
          </span>
        )}
      </div>
    </div>
  );
}

const COLLAPSED_LIMIT = 5;

function KanbanColumn({ column, tasks, onTaskClick }) {
  const { ref } = useDroppable({ id: column });
  const [limit, setLimit] = useState(COLLAPSED_LIMIT);
  const shown = tasks.slice(0, limit);
  const remaining = tasks.length - shown.length;

  return (
    <div
      ref={ref}
      className="rounded-2xl p-3 bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 transition-colors"
    >
      <div className="flex items-center gap-2 px-1 mb-3">
        <span className={`w-2 h-2 rounded-full ${COLUMN_DOTS[column]}`} />
        <h3 className="text-sm font-semibold text-black dark:text-white">{COLUMN_LABELS[column]}</h3>
        <span className="text-sm text-neutral-400">· {tasks.length}</span>
      </div>

      <div className="flex flex-col gap-2.5">
        {shown.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            onClick={() => onTaskClick(task)}
          />
        ))}
        {remaining > 0 && (
          <button
            onClick={() => setLimit(limit + COLLAPSED_LIMIT)}
            className="text-xs font-bold text-neutral-500 hover:text-black dark:hover:text-white py-2 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700"
          >
            View {Math.min(remaining, COLLAPSED_LIMIT)} more ({remaining} left)
          </button>
        )}
        {limit > COLLAPSED_LIMIT && (
          <button
            onClick={() => setLimit(COLLAPSED_LIMIT)}
            className="text-xs font-bold text-neutral-400 hover:text-black dark:hover:text-white py-1"
          >
            Show less
          </button>
        )}
        {tasks.length === 0 && (
          <div className="h-24 border-2 border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl flex items-center justify-center text-neutral-400 text-xs">
            Drop tasks here
          </div>
        )}
      </div>
    </div>
  );
}

export default function KanbanBoard({ tasks, onTasksChange, onOpen, visible = () => true }) {
  const handleDragEnd = async (event) => {
    if (event.canceled) return;

    const activeId = event.operation.source?.id;
    const newStatus = event.operation.target?.id;

    if (!activeId || !newStatus || !COLUMNS.includes(newStatus)) return;

    const draggedTask = tasks.find((t) => t.id === activeId);
    if (!draggedTask || draggedTask.status === newStatus) return;

    // Only this card changes: the rest may have been updated live in the meantime.
    const move = (status) => onTasksChange((all) => all.map((t) => (t.id === activeId ? { ...t, status } : t)));
    move(newStatus);

    try {
      await q(
        supabase.from("tasks").update({ status: newStatus }).eq("id", activeId),
      );
    } catch {
      move(draggedTask.status);
    }
  };

  return (
    <DragDropProvider onDragEnd={handleDragEnd}>
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-start">
        {COLUMNS.map((col) => (
          <KanbanColumn
            key={col}
            column={col}
            tasks={tasks.filter((t) => t.status === col && visible(t))}
            onTaskClick={(t) => onOpen(t.id)}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}
