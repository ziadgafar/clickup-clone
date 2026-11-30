export const COLUMNS = ["todo", "in_progress", "blocked", "review", "done"];

export const COLUMN_LABELS = {
  todo: "To Do",
  in_progress: "In Progress",
  blocked: "Blocked",
  review: "Review",
  done: "Done",
};

export const COLUMN_DOTS = {
  todo: "bg-neutral-400",
  in_progress: "bg-blue-400",
  blocked: "bg-red-400",
  review: "bg-yellow-400",
  done: "bg-green-400",
};

// Pastel pill per tag/skill name, stable across renders (same name, same colour).
const PILLS = ["#f8b4d9", "#fde68a", "#fca5a5", "#bbf7d0", "#a5f3fc", "#fdba74", "#c4b5fd", "#d9f99d", "#e7e5e4"];
export const pillColor = (name) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  return PILLS[Math.abs(h) % PILLS.length];
};
