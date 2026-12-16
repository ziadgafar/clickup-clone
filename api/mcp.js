// MCP server (Streamable HTTP, stateless, JSON responses) so teammates' Claude can manage tasks.
// Auth: personal token from the /connect page, as "Authorization: Bearer psd_..." or ?token=psd_...
// Runs with the service role key, so every tool below scopes writes to the token's user itself.
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { summarizeSkills } from "../src/skills.js";

const STATUSES = ["todo", "in_progress", "blocked", "review", "done"];
const PRIORITIES = ["low", "medium", "high"];
const BUCKET = "task-images";
const IMAGES = Symbol("images"); // MCP image blocks riding on a result; JSON.stringify skips symbol keys
// ponytail: images are downscaled on upload (~200 KB each); cap keeps get_task under Vercel's 4.5 MB response limit.
const MAX_IMAGES = 10;
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const imageFields = {
  data: { type: "string", description: "Base64 image (png, jpeg, webp, gif), plain or as a data: URL" },
  url: { type: "string", description: "Or an https URL to fetch the image from" },
};
const TASK_COLS =
  "id, project_id, title, description, status, priority, archived, skills, learned, created_at, assignee:profiles!tasks_assigned_to_fkey(name, email), tags(name)";

const taskFields = {
  title: { type: "string" },
  description: { type: "string" },
  status: { type: "string", enum: STATUSES },
  priority: { type: "string", enum: PRIORITIES },
  assignee_email: { type: "string", description: "Team member email; see list_team" },
  tags: { type: "array", items: { type: "string" }, description: "Existing tag names; replaces current tags" },
  skills: {
    type: "array",
    items: { type: "string" },
    description: "Skills/tech used or practiced on this task, e.g. [\"React\", \"Supabase RLS\"]; replaces current skills",
  },
  learned: { type: "string", description: "What was learned doing this task (short notes)" },
};

const TOOLS = [
  { name: "list_projects", description: "List all projects.", inputSchema: { type: "object", properties: {} } },
  { name: "list_team", description: "List team members (for assigning tasks).", inputSchema: { type: "object", properties: {} } },
  { name: "list_tags", description: "List available task tags.", inputSchema: { type: "object", properties: {} } },
  {
    name: "list_tasks",
    description: "List active tasks, optionally filtered by project, status, or only those assigned to me. Archived tasks are hidden unless include_archived.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "integer" },
        status: { type: "string", enum: STATUSES },
        mine: { type: "boolean", description: "Only tasks assigned to me" },
        include_archived: { type: "boolean", description: "Also return archived tasks" },
      },
    },
  },
  {
    name: "get_task",
    description: "Get one task with its comments, its checklist, its history (who created, assigned, moved and edited it) and its attached images (screenshots, mockups) as image content.",
    inputSchema: { type: "object", properties: { task_id: { type: "integer" } }, required: ["task_id"] },
  },
  {
    name: "add_task_image",
    description: "Attach an image (screenshot, mockup) to a task. Give data (base64) or url. Max 4 MB.",
    inputSchema: { type: "object", properties: { task_id: { type: "integer" }, ...imageFields }, required: ["task_id"] },
  },
  {
    name: "delete_task_image",
    description: "Remove an image from a task by its file name (from get_task's images list).",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "integer" }, name: { type: "string" } },
      required: ["task_id", "name"],
    },
  },
  {
    name: "set_project_icon",
    description: "Set a project's icon (shown in the sidebar and project header). Give data (base64) or url. Max 1 MB.",
    inputSchema: { type: "object", properties: { project_id: { type: "integer" }, ...imageFields }, required: ["project_id"] },
  },
  {
    name: "create_task",
    description: "Create a task in a project. Defaults: status todo, priority medium.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "integer" }, ...taskFields },
      required: ["project_id", "title"],
    },
  },
  {
    name: "update_task",
    description: "Update fields of a task. Only provided fields change. assignee_email \"\" unassigns.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "integer" },
        ...taskFields,
        archived: { type: "boolean", description: "true hides the task from the board; false restores it" },
      },
      required: ["task_id"],
    },
  },
  {
    name: "add_checklist_items",
    description: "Add steps to a task's checklist. Use it to break a task into small steps.",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "integer" }, items: { type: "array", items: { type: "string" }, minItems: 1 } },
      required: ["task_id", "items"],
    },
  },
  {
    name: "set_checklist_item",
    description: "Tick (done true) or untick a checklist step. Item ids come from get_task's checklist.",
    inputSchema: {
      type: "object",
      properties: { item_id: { type: "integer" }, done: { type: "boolean" } },
      required: ["item_id", "done"],
    },
  },
  {
    name: "add_comment",
    description: "Comment on a task as me.",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "integer" }, content: { type: "string" } },
      required: ["task_id", "content"],
    },
  },
  {
    name: "skills_summary",
    description:
      "Skills used and lessons learned across tasks, for summarizing what I learned on a project. Returns skills ranked by how often they were used (most_used), by when first picked up (newest, with first/last used dates), and every learned note, newest first.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "integer", description: "Limit to one project" },
        mine: { type: "boolean", description: "Only tasks assigned to me" },
      },
    },
  },
  {
    name: "create_project",
    description: "Create an internal project owned by me (status planning).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: PRIORITIES },
      },
      required: ["name"],
    },
  },
];

async function q(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

async function userIdByEmail(db, email) {
  if (email === "") return null;
  const rows = await q(db.from("profiles").select("id").ilike("email", email));
  if (!rows.length) throw new Error(`No team member with email ${email}. Use list_team.`);
  return rows[0].id;
}

async function tagIdsByName(db, names) {
  const all = await q(db.from("tags").select("id, name"));
  return names.map((n) => {
    const tag = all.find((t) => t.name.toLowerCase() === n.toLowerCase());
    if (!tag) throw new Error(`Unknown tag "${n}". Available: ${all.map((t) => t.name).join(", ")}`);
    return tag.id;
  });
}

async function setTags(db, taskId, names) {
  const ids = await tagIdsByName(db, names);
  await q(db.from("task_tags").delete().eq("task_id", taskId));
  if (ids.length) await q(db.from("task_tags").insert(ids.map((tag_id) => ({ task_id: taskId, tag_id }))));
}

function check(args) {
  if (args.status !== undefined && !STATUSES.includes(args.status)) throw new Error(`status must be one of ${STATUSES}`);
  if (args.priority !== undefined && !PRIORITIES.includes(args.priority)) throw new Error(`priority must be one of ${PRIORITIES}`);
}

// {data | url} -> { bytes, type }. Only image types the buckets accept.
async function readImage(a, maxBytes) {
  let bytes, type;
  if (a.data) {
    const m = /^data:([^;,]+);base64,/.exec(a.data);
    bytes = Buffer.from(m ? a.data.slice(m[0].length) : a.data, "base64");
    type = m?.[1] ?? sniff(bytes);
  } else if (a.url) {
    if (!/^https:\/\//i.test(a.url)) throw new Error("url must be https");
    const res = await fetch(a.url);
    if (!res.ok) throw new Error(`Fetching url failed: HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
    type = res.headers.get("content-type")?.split(";")[0] || sniff(bytes);
  } else throw new Error("Give data (base64) or url");
  if (!IMAGE_TYPES[type]) throw new Error(`Unsupported image type ${type}; use png, jpeg, webp or gif`);
  if (!bytes.length || bytes.length > maxBytes) throw new Error(`Image must be 1 byte to ${maxBytes / 1048576} MB`);
  return { bytes, type };
}

function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 3).toString() === "GIF") return "image/gif";
  if (b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return "unknown";
}

const taskById = (db, id) => q(db.from("tasks").select(TASK_COLS).eq("id", id).single());

const handlers = {
  list_projects: (db) =>
    q(db.from("projects").select("id, name, description, status, priority, icon").order("id")),
  list_team: (db) => q(db.from("profiles").select("name, email, role").order("name")),
  list_tags: (db) => q(db.from("tags").select("name").order("name")),

  list_tasks: (db, a, userId) => {
    let query = db.from("tasks").select(TASK_COLS).order("id");
    if (a.project_id) query = query.eq("project_id", a.project_id);
    if (a.status) query = query.eq("status", a.status);
    if (a.mine) query = query.eq("assigned_to", userId);
    if (!a.include_archived) query = query.eq("archived", false);
    return q(query);
  },

  get_task: async (db, a) => {
    const task = await q(
      db
        .from("tasks")
        .select(`${TASK_COLS}, comments(content, created_at, author:profiles(name)), checklist:checklist_items(id, text, done), history:task_history(actor_name, field, old_value, new_value, created_at)`)
        .eq("id", a.task_id)
        .order("created_at", { referencedTable: "history" })
        .order("id", { referencedTable: "history" })
        .order("id", { referencedTable: "checklist" })
        .single(),
    );
    const files = (await q(db.storage.from(BUCKET).list(`${a.task_id}`, { sortBy: { column: "name", order: "asc" } }))).filter((f) => !f.name.startsWith("."));
    task.images = files.map((f) => f.name);
    task[IMAGES] = await Promise.all(
      files.slice(0, MAX_IMAGES).map(async (f) => {
        const blob = await q(db.storage.from(BUCKET).download(`${a.task_id}/${f.name}`));
        return { type: "image", mimeType: blob.type || "image/webp", data: Buffer.from(await blob.arrayBuffer()).toString("base64") };
      }),
    );
    return task;
  },

  add_task_image: async (db, a) => {
    await q(db.from("tasks").select("id").eq("id", a.task_id).single());
    const { bytes, type } = await readImage(a, 4 * 1048576);
    const name = `${Date.now()}-claude.${IMAGE_TYPES[type]}`;
    await q(db.storage.from(BUCKET).upload(`${a.task_id}/${name}`, bytes, { contentType: type }));
    return { task_id: a.task_id, added: name };
  },

  delete_task_image: async (db, a) => {
    if (a.name.includes("/")) throw new Error("name is a file name from get_task's images list");
    const removed = await q(db.storage.from(BUCKET).remove([`${a.task_id}/${a.name}`]));
    if (!removed.length) throw new Error(`No image ${a.name} on task ${a.task_id}`);
    return { task_id: a.task_id, deleted: a.name };
  },

  set_project_icon: async (db, a) => {
    const { bytes, type } = await readImage(a, 1048576);
    const path = `projects/${a.project_id}/icon.${IMAGE_TYPES[type]}`;
    await q(db.storage.from("icons").upload(path, bytes, { contentType: type, upsert: true }));
    const icon = `${db.storage.from("icons").getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    const rows = await q(db.from("projects").update({ icon }).eq("id", a.project_id).select("id, name, icon"));
    if (!rows.length) throw new Error(`Project ${a.project_id} not found`);
    return rows[0];
  },

  create_task: async (db, a, userId) => {
    check(a);
    const task = await q(
      db
        .from("tasks")
        .insert({
          project_id: a.project_id,
          title: a.title,
          description: a.description ?? null,
          status: a.status ?? "todo",
          priority: a.priority ?? "medium",
          skills: a.skills ?? [],
          learned: a.learned ?? null,
          assigned_to: a.assignee_email ? await userIdByEmail(db, a.assignee_email) : null,
          created_by: userId,
        })
        .select("id")
        .single(),
    );
    if (a.tags?.length) await setTags(db, task.id, a.tags);
    return taskById(db, task.id);
  },

  update_task: async (db, a) => {
    check(a);
    const patch = {};
    for (const k of ["title", "description", "status", "priority", "archived", "skills", "learned"]) if (a[k] !== undefined) patch[k] = a[k];
    if (a.assignee_email !== undefined) patch.assigned_to = await userIdByEmail(db, a.assignee_email);
    if (Object.keys(patch).length) {
      const rows = await q(db.from("tasks").update(patch).eq("id", a.task_id).select("id"));
      if (!rows.length) throw new Error(`Task ${a.task_id} not found`);
    }
    if (a.tags) await setTags(db, a.task_id, a.tags);
    return taskById(db, a.task_id);
  },

  skills_summary: async (db, a, userId) => {
    let query = db.from("tasks").select("id, title, skills, learned, created_at");
    if (a.project_id) query = query.eq("project_id", a.project_id);
    if (a.mine) query = query.eq("assigned_to", userId);
    return summarizeSkills(await q(query));
  },

  add_checklist_items: (db, a) =>
    q(db.from("checklist_items").insert(a.items.map((text) => ({ task_id: a.task_id, text }))).select("id, text, done")),

  set_checklist_item: async (db, a) => {
    const rows = await q(db.from("checklist_items").update({ done: a.done }).eq("id", a.item_id).select("id, task_id, text, done"));
    if (!rows.length) throw new Error(`Checklist item ${a.item_id} not found`);
    return rows[0];
  },

  add_comment: (db, a, userId) =>
    q(db.from("comments").insert({ task_id: a.task_id, content: a.content, user_id: userId }).select().single()),

  create_project: (db, a, userId) =>
    q(
      db
        .from("projects")
        .insert({
          name: a.name,
          description: a.description ?? null,
          priority: a.priority ?? "medium",
          status: "planning",
          type: "internal",
          owner_id: userId,
        })
        .select()
        .single(),
    ),
};

// One JSON-RPC message -> response object, or null for notifications.
export async function rpc(msg, db, userId) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  if (msg.id === undefined || msg.id === null) return null;

  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "psd-task-manager", version: "1.0.0" },
        instructions: "Task manager for the PSD team. Use list_projects/list_team first to find ids and emails. When finishing a task, fill skills and learned; use skills_summary to recap what was learned on a project.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const { name, arguments: args = {} } = msg.params ?? {};
      const fn = handlers[name];
      if (!fn) return { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool ${name}` } };
      try {
        const data = await fn(db, args, userId);
        return reply({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }, ...(data?.[IMAGES] ?? [])] });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e.message }], isError: true });
      }
    }
    default:
      return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).setHeader("Allow", "POST").end();

  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || req.query.token;
  if (!token) return res.status(401).json({ error: "Missing token. Get one at /connect." });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return res.status(500).json({ error: "Server misconfigured: SUPABASE_SERVICE_ROLE_KEY not set in Vercel." });

  const connect = (headers = {}) =>
    createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
      global: { headers },
    });
  let db = connect();
  const hash = createHash("sha256").update(token).digest("hex");
  const { data: row } = await db
    .from("api_tokens")
    .select("user_id, profiles(approved)")
    .eq("token_hash", hash)
    .maybeSingle();
  if (!row) return res.status(401).json({ error: "Invalid token. Generate a new one at /connect." });
  if (!row.profiles?.approved) return res.status(403).json({ error: "Account not approved by an admin." });
  db = connect({ "x-actor-id": row.user_id }); // task_history credits changes to this person

  const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => rpc(m, db, row.user_id)))).filter(Boolean);
    return out.length ? res.status(200).json(out) : res.status(202).end();
  }
  const out = await rpc(body, db, row.user_id);
  return out ? res.status(200).json(out) : res.status(202).end();
}
