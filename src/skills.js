// Skills summary over tasks; shared by the Skills page and the MCP skills_summary tool.
// tasks: [{ id, title, skills, learned, created_at }]. Skills merge case-insensitively; first spelling wins.
export function summarizeSkills(tasks) {
  const bySkill = {};
  for (const t of [...tasks].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)))
    for (const s of t.skills ?? []) {
      const k = s.trim().toLowerCase();
      if (!k) continue;
      const e = (bySkill[k] ??= { skill: s.trim(), count: 0, tasks: [], first_used: t.created_at });
      e.count++;
      e.tasks.push(t.title);
      e.last_used = t.created_at;
    }
  const all = Object.values(bySkill);
  return {
    task_count: tasks.length,
    most_used: [...all].sort((a, b) => b.count - a.count || (a.last_used < b.last_used ? 1 : -1)),
    newest: [...all].sort((a, b) => (a.first_used < b.first_used ? 1 : -1)),
    learned: tasks
      .filter((t) => t.learned)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((t) => ({ task_id: t.id, title: t.title, learned: t.learned, date: t.created_at })),
  };
}
