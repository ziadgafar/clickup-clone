// node scripts/mcp.check.js — offline check of the MCP JSON-RPC layer with a fake Supabase client.
import assert from "node:assert/strict";
import { rpc } from "../api/mcp.js";
import { likeAnywhere } from "../src/like.js";

// Fake query builder: every chained call returns itself; awaiting pops the next canned result for that table.
function fakeDb(results) {
  const calls = [];
  const from = (table) => {
    const b = new Proxy({}, {
      get: (_, m) => m === "then"
        ? (ok, bad) => Promise.resolve(results[table].shift()).then(ok, bad)
        : (...args) => (calls.push([table, m, ...args]), b),
    });
    return b;
  };
  return { from, calls };
}

const call = (name, args, db, id = 1) =>
  rpc({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, db, "user-1");

const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
assert.equal(init.result.protocolVersion, "2025-06-18");
assert.equal(await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
assert.equal((await rpc({ jsonrpc: "2.0", id: 2, method: "nope" })).error.code, -32601);
const names = (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/list" })).result.tools.map((t) => t.name);
assert.ok(names.includes("create_task") && names.includes("update_task"));

// create_task: resolves assignee + tags, sets created_by to token user
const db = fakeDb({
  profiles: [{ data: [{ id: "user-2" }] }],
  tasks: [{ data: { id: 7 } }, { data: { id: 7, title: "Fix login" } }],
  tags: [{ data: [{ id: 1, name: "bug" }, { id: 2, name: "urgent" }] }],
  task_tags: [{ data: null }, { data: null }],
});
const r = await call("create_task", { project_id: 3, title: "Fix login", assignee_email: "a@b.c", tags: ["BUG"] }, db);
assert.equal(r.result.isError, undefined, r.result.content[0].text);
const insert = db.calls.find(([t, m]) => t === "tasks" && m === "insert")[2];
assert.deepEqual(
  { a: insert.assigned_to, c: insert.created_by, s: insert.status, p: insert.priority },
  { a: "user-2", c: "user-1", s: "todo", p: "medium" },
);
assert.deepEqual(db.calls.find(([t, m]) => t === "task_tags" && m === "insert")[2], [{ task_id: 7, tag_id: 1 }]);

// validation and unknown tag surface as tool errors, not crashes
assert.equal((await call("create_task", { project_id: 1, title: "x", status: "bogus" }, fakeDb({}))).result.isError, true);
const badTag = await call("update_task", { task_id: 1, tags: ["nope"] }, fakeDb({ tags: [{ data: [{ id: 1, name: "bug" }] }] }));
assert.match(badTag.result.content[0].text, /Unknown tag "nope". Available: bug/);

// update_task on missing task
const missing = await call("update_task", { task_id: 99, title: "y" }, fakeDb({ tasks: [{ data: [] }] }));
assert.match(missing.result.content[0].text, /Task 99 not found/);

console.log("mcp check ok");

// list_tasks hides archived unless asked
const lt = fakeDb({ tasks: [{ data: [] }, { data: [] }] });
await call("list_tasks", {}, lt);
assert.ok(lt.calls.some(([, m, col, v]) => m === "eq" && col === "archived" && v === false));
lt.calls.length = 0;
await call("list_tasks", { include_archived: true }, lt);
assert.ok(!lt.calls.some(([, m, col]) => m === "eq" && col === "archived"));
console.log("archive check ok");

// skills_summary: case-insensitive merge, ranked by count, newest by first use, learned newest first
const sk = await call("skills_summary", { project_id: 3 }, fakeDb({ tasks: [{ data: [
  { id: 2, title: "B", skills: ["react ", "Go"], learned: "goroutines", created_at: "2026-02-01" },
  { id: 1, title: "A", skills: ["React", "SQL"], learned: "hooks", created_at: "2026-01-01" },
] }] }));
const sum = JSON.parse(sk.result.content[0].text);
assert.deepEqual(sum.most_used[0], { skill: "React", count: 2, tasks: ["A", "B"], first_used: "2026-01-01", last_used: "2026-02-01" });
assert.equal(sum.newest[0].skill, "Go");
assert.deepEqual(sum.learned.map((l) => l.title), ["B", "A"]);
console.log("skills check ok");

// get_task attaches stored images as MCP image blocks after the JSON text
const img = fakeDb({ tasks: [{ data: { id: 5, title: "Mockup" } }] });
img.storage = { from: () => ({
  list: async () => ({ data: [{ name: ".emptyFolderPlaceholder" }, { name: "1.webp" }] }),
  download: async () => ({ data: new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" }) }),
}) };
const gt = await call("get_task", { task_id: 5 }, img);
assert.equal(gt.result.isError, undefined, gt.result.content[0].text);
assert.deepEqual(JSON.parse(gt.result.content[0].text).images, ["1.webp"]);
assert.deepEqual(gt.result.content[1], { type: "image", mimeType: "image/webp", data: "AQID" });
console.log("images check ok");

// add_task_image: data URL -> stored under <task_id>/ with the right type; junk rejected
const up = fakeDb({ tasks: [{ data: { id: 5 } }, { data: { id: 5 } }, { data: { id: 5 } }] });
const uploads = [];
up.storage = { from: (b) => ({ upload: async (path, bytes, o) => (uploads.push([b, path, bytes.length, o.contentType]), { data: {} }) }) };
const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
const at = await call("add_task_image", { task_id: 5, data: png }, up);
assert.equal(at.result.isError, undefined, at.result.content[0].text);
assert.match(uploads[0][1], /^5\/\d+-claude\.png$/);
assert.equal(uploads[0][3], "image/png");
const bad = await call("add_task_image", { task_id: 5, data: Buffer.from("hello").toString("base64") }, up);
assert.match(bad.result.content[0].text, /Unsupported image type/);
assert.match((await call("add_task_image", { task_id: 5, url: "http://x" }, up)).result.content[0].text, /https/);

// set_project_icon: raw base64 jpeg sniffed, upserted, URL saved on the project
const ic = fakeDb({ projects: [{ data: [{ id: 3, name: "Aqary", icon: "u" }] }] });
ic.storage = { from: () => ({
  upload: async (path, _b, o) => (assert.equal(path, "projects/3/icon.jpg"), assert.equal(o.upsert, true), { data: {} }),
  getPublicUrl: (path) => ({ data: { publicUrl: `https://cdn/${path}` } }),
}) };
const si = await call("set_project_icon", { project_id: 3, data: Buffer.from([0xff, 0xd8, 0xff]).toString("base64") }, ic);
assert.equal(si.result.isError, undefined, si.result.content[0].text);
assert.match(ic.calls.find(([t, m]) => t === "projects" && m === "update")[2].icon, /^https:\/\/cdn\/projects\/3\/icon\.jpg\?v=\d+$/);
console.log("image tools check ok");

// checklist tools; search text is matched literally
const cl = fakeDb({ checklist_items: [{ data: [{ id: 1 }, { id: 2 }] }, { data: [] }] });
await call("add_checklist_items", { task_id: 5, items: ["a", "b"] }, cl);
assert.deepEqual(cl.calls.find(([, m]) => m === "insert")[2], [{ task_id: 5, text: "a" }, { task_id: 5, text: "b" }]);
assert.match((await call("set_checklist_item", { item_id: 9, done: true }, cl)).result.content[0].text, /item 9 not found/);
assert.equal(likeAnywhere('50%,"x"'), String.raw`"%50\\%,\"x\"%"`);
console.log("checklist check ok");
