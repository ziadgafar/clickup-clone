import { createContext, createElement, useContext, useState } from "react";
import { supabase, q } from "../supabase";

export const STATUS = { ok: "Healthy", paused: "Paused", bad: "Unhealthy", manual: "By hand" };
export const group = (s) => (s === "ACTIVE_HEALTHY" ? "ok" : s === "INACTIVE" ? "paused" : /UNHEALTHY|FAILED/.test(s) ? "bad" : "other");
export const words = (s) => { const t = s.toLowerCase().replaceAll("_", " "); return t.charAt(0).toUpperCase() + t.slice(1); };
export const when = (v) => (v ? new Date(v).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "None found");
export const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const message = (e) =>
  (e?.message || "Something went wrong. Try again")
    .replace(/\{(\d{4}-[^}]+Z)\}/g, (_, t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
// Runs one action at a time and shows its error.
export function useRun() {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (f) => {
    if (busy)
      return;
    setBusy(true);
    setError("");
    try {
      await f();
    }
    catch (e) {
      setError(message(e));
    }
    finally {
      setBusy(false);
    }
  };
  return { busy, run, problem: error ? createElement("p", { className: "note bad", role: "alert" }, error) : null };
}
export const fields = (form) => Object.fromEntries(new FormData(form));

export async function call(action, body = {}) {
  const { data } = await supabase.auth.getSession();
  let r, j;
  try {
    r = await fetch(`/api/databases?action=${action}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify(body) });
    j = await r.json();
  } catch { throw new Error("Could not reach the server. Check your connection"); }
  if (!r.ok) throw new Error(j.error ?? "Something went wrong. Try again");
  return j;
}
// Row-level security keeps these to your own rows.
export const loadMine = async () => {
  const [projects, manual] = await Promise.all([q(supabase.from("supabase_projects").select("ref, client, purpose, totals")), q(supabase.from("supabase_manual").select("*").order("name"))]);
  return { projects, manual };
};
export const saveProject = (row) => q(supabase.from("supabase_projects").upsert(row, { onConflict: "user_id,ref" }));
export const saveManual = ({ id, ...row }) => q(id ? supabase.from("supabase_manual").update(row).eq("id", id) : supabase.from("supabase_manual").insert(row));
export const remove = (table, id) => q(supabase.from(table).delete().eq("id", id));

export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
