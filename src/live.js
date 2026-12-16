import { useEffect, useEffectEvent } from "react";
import { supabase } from "./supabase";

// Calls onChange shortly after anyone changes one of these tables (see supabase/011_checklists_live.sql).
// ponytail: any change refetches, whichever task it was on. Filter by task or project if the team gets busy.
export function useLive(tables, onChange) {
  const fire = useEffectEvent(onChange);
  const key = tables.join();

  useEffect(() => {
    let timer;
    // One save touches several rows (task, then tags), so wait for it to settle.
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fire(), 300);
    };
    const channel = supabase.channel(`live-${crypto.randomUUID()}`);
    for (const table of key.split(",")) channel.on("postgres_changes", { event: "*", schema: "public", table }, soon);
    // Also on (re)connect: changes made while offline or asleep were missed.
    channel.subscribe((status) => status === "SUBSCRIBED" && soon());
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [key]);
}
