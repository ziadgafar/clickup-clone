import { createClient } from "@supabase/supabase-js";

// ponytail: global loading state. A button clicked shortly before a Supabase request gets
// data-busy (spinner, disabled) until all requests settle. Switch to per-button state if it misfires.
let inflight = 0;
let clicked = null;
const busy = new Set();

// Capture records which button; bubble refreshes the time after the handler ran (window.confirm can block).
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  clicked = b ? { b, t: Date.now() } : null;
}, true);
document.addEventListener("click", () => {
  if (clicked) clicked.t = Date.now();
});

function settle() {
  // Grace period so multi-step saves (update, then tags, then refetch) keep one continuous spinner.
  setTimeout(() => {
    if (inflight) return;
    for (const b of busy) {
      delete b.dataset.busy;
      b.disabled = false;
    }
    busy.clear();
  }, 150);
}

async function trackedFetch(...args) {
  inflight++;
  if (clicked && Date.now() - clicked.t < 500) {
    clicked.b.dataset.busy = "";
    clicked.b.disabled = true;
    busy.add(clicked.b);
    clicked = null;
  }
  try {
    return await fetch(...args);
  } finally {
    inflight--;
    settle();
  }
}

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { global: { fetch: trackedFetch } },
);

// Throw on error so callers can use plain try/catch like before.
export async function q(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function setTaskTags(taskId, tagIds) {
  await q(supabase.from("task_tags").delete().eq("task_id", taskId));
  if (tagIds.length)
    await q(
      supabase
        .from("task_tags")
        .insert(tagIds.map((tag_id) => ({ task_id: taskId, tag_id }))),
    );
}

// "React, SQL ," -> ["React", "SQL"]
export const toSkills = (text) => text.split(",").map((s) => s.trim()).filter(Boolean);

// Task images live in Storage under "<task_id>/" (see supabase/007_task_images.sql).
export const BUCKET = "task-images";
export async function removeTaskImages(taskId) {
  const files = await q(supabase.storage.from(BUCKET).list(`${taskId}`));
  if (files.length) await q(supabase.storage.from(BUCKET).remove(files.map((f) => `${taskId}/${f.name}`)));
}

// Downscale to WebP (max 1600px) so Claude, via /api/mcp get_task, gets small readable images.
async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((ok) => canvas.toBlob(ok, "image/webp", 0.85));
}

export const imagesOnly = (files) => [...(files ?? [])].filter((f) => f.type.startsWith("image/"));

export async function uploadTaskImages(taskId, files) {
  for (const [i, f] of files.entries())
    await q(supabase.storage.from(BUCKET).upload(`${taskId}/${Date.now()}-${i}.webp`, await shrink(f), { contentType: "image/webp" }));
}

// Profile pictures and project icons (see supabase/008_custom_icons.sql). Fixed path + ?v= so the new one shows at once.
export async function uploadIcon(path, file) {
  await q(supabase.storage.from("icons").upload(path, await shrink(file, 256), { contentType: "image/webp", upsert: true }));
  return `${supabase.storage.from("icons").getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
}
