import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import Navbar from "./Navbar";
import TaskSearch from "./TaskSearch";

export default function Layout({ children }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sidebar-collapsed") === "1");
  const approved = useAuth().user?.approved;
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      // code, not key: also works on an Arabic keyboard layout
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== "KeyK") return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem("sidebar-collapsed", c ? "0" : "1");
      return !c;
    });
  return (
    <div className="min-h-screen w-full bg-neutral-100 dark:bg-neutral-950">
      <Navbar collapsed={collapsed} onToggle={toggle} onSearch={() => setSearching(true)} />
      {approved && searching && <TaskSearch onClose={() => setSearching(false)} />}
      <main className={`${collapsed ? "md:ml-16" : "md:ml-60"} p-2 sm:p-3`}>
        <div className="min-h-[calc(100vh-1.5rem)] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 sm:p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
