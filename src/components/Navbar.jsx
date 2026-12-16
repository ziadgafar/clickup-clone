import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { supabase, q, uploadIcon, imagesOnly } from "../supabase";
import Avatar from "./Avatar";
import ProjectIcon from "./ProjectIcon";
import CreateProjectModal from "./CreateProjectModal";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const Icon = ({ d, className = "size-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className={`${className} shrink-0`} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);
const ICONS = {
  database: "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
  folder: "M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z",
  team: "M15 19.1a9.4 9.4 0 0 0 3.8.8 9 9 0 0 0 2.2-.3 3 3 0 0 0-5.5-1.6M15 19.1v0a6 6 0 0 0-12 0M12 6.4a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0zm8.3 2.2a2.6 2.6 0 1 1-5.3 0 2.6 2.6 0 0 1 5.3 0z",
  connect: "M13.2 8.8a4.5 4.5 0 0 1 1.2 7.2l-4.5 4.5a4.5 4.5 0 0 1-6.4-6.4l1.8-1.8m13.4-.6 1.8-1.8a4.5 4.5 0 0 0-6.4-6.4l-4.5 4.5a4.5 4.5 0 0 0 1.2 7.2",
  sun: "M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z",
  moon: "M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z",
  panel: "M3.75 6A2.25 2.25 0 0 1 6 3.75h12A2.25 2.25 0 0 1 20.25 6v12A2.25 2.25 0 0 1 18 20.25H6A2.25 2.25 0 0 1 3.75 18V6ZM9.75 3.75v16.5",
  logout: "M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9",
};

const item = (c) => ({ isActive }) =>
  `flex items-center gap-3 shrink-0 px-3 py-2 rounded-xl text-sm transition-colors ${c ? "md:justify-center md:px-2" : ""} ${
    isActive
      ? "bg-neutral-100 dark:bg-neutral-800 text-black dark:text-white font-semibold"
      : "text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900"
  }`;

// Collapsed (md+ only): just the trident X mark.
const Logo = ({ collapsed }) => (
  <Link to="/projects" className="flex items-center shrink-0">
    {/* Navy wordmark is unreadable on dark bg, so render it white there */}
    <img src="/logo.png" alt="Poseidon X" className={`h-7 dark:brightness-0 dark:invert ${collapsed ? "md:hidden" : ""}`} />
    {collapsed && <img src="/favicon.png" alt="Poseidon X" className="hidden md:block h-8 dark:brightness-0 dark:invert" />}
  </Link>
);

function ThemeButton() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      title={theme === "light" ? "Dark mode" : "Light mode"}
      className="p-2 rounded-full text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
    >
      <Icon d={theme === "light" ? ICONS.moon : ICONS.sun} />
    </button>
  );
}

export default function Navbar({ collapsed: c = false, onToggle }) {
  const { user, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const [projects, setProjects] = useState([]);
  const [team, setTeam] = useState([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!user?.approved) return;
    const loadProjects = () => q(supabase.from("projects").select("id, name, icon").order("name")).then(setProjects).catch(() => {});
    loadProjects();
    window.addEventListener("projects-changed", loadProjects);
    q(supabase.from("profiles").select("id, name, profile_picture").eq("approved", true).order("name"))
      .then(setTeam)
      .catch(() => {});
    return () => window.removeEventListener("projects-changed", loadProjects);
  }, [user?.approved, id]);

  // Logged out (login/register pages): slim top bar.
  if (!user)
    return (
      <nav className="flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-24 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeButton />
          <Link to="/login" className="px-3 py-2 text-sm font-bold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg">
            Login
          </Link>
          <Link to="/register" className="px-3 py-2 text-sm font-bold bg-accent text-white rounded-lg hover:brightness-95">
            Sign Up
          </Link>
        </div>
      </nav>
    );

  const changePicture = async (e) => {
    const [file] = imagesOnly(e.target.files);
    e.target.value = "";
    if (!file) return;
    try {
      const url = await uploadIcon(`users/${user.id}/avatar.webp`, file);
      await q(supabase.from("profiles").update({ profile_picture: url }).eq("id", user.id));
      await refresh();
      setTeam((t) => t.map((m) => (m.id === user.id ? { ...m, profile_picture: url } : m)));
    } catch (err) {
      alert(err.message || "Failed to change picture.");
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const hideIfC = c ? "md:hidden" : "";

  // Mobile: top bar with a scrolling link strip. md+: fixed left sidebar, collapsible to icons.
  return (
    <>
    <aside className={`group/side flex flex-col gap-3 p-3 bg-neutral-100 dark:bg-neutral-950 md:fixed md:inset-y-0 md:left-0 md:gap-6 ${c ? "md:w-16 md:px-2 md:py-4" : "md:w-60 md:p-4"}`}>
      <div className={`flex items-center justify-between md:pt-2 ${c ? "md:flex-col md:gap-3" : "md:px-2"}`}>
        <Logo collapsed={c} />
        {onToggle && (
          <button
            onClick={onToggle}
            title={c ? "Expand sidebar" : "Collapse sidebar"}
            className={`hidden md:block p-1 rounded-md text-neutral-400 dark:text-neutral-500 hover:text-black dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-opacity ${c ? "" : "md:opacity-0 group-hover/side:opacity-100 focus-visible:opacity-100"}`}
          >
            <Icon d={ICONS.panel} className="size-4" />
          </button>
        )}
        <div className="md:hidden flex items-center gap-1">
          <ThemeButton />
          <button onClick={handleLogout} title="Logout" className="p-2 text-neutral-500 hover:text-red-500">
            <Icon d={ICONS.logout} />
          </button>
        </div>
      </div>

      {user.approved && (
        <div className="flex flex-col gap-1">
          <p className={`hidden md:block px-3 mb-1 ${hideIfC} text-[0.6875rem] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500`}>
            Main menu
          </p>
          <nav className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
            <NavLink to="/projects" title="Projects" className={item(c)}>
              <Icon d={ICONS.folder} /><span className={hideIfC}>Projects</span>
              {projects.length > 0 && (
                <span className={`${hideIfC} ml-auto min-w-6 px-2 rounded-full bg-accent text-white text-[0.6875rem] font-semibold text-center`}>{projects.length}</span>
              )}
            </NavLink>
            {/* Project tree (desktop only): each item draws its own rounded elbow off the rail,
                and the rail continues below it unless it is the last; the active elbow turns blue. */}
            {projects.length > 0 && (
              <div className={`hidden md:flex flex-col gap-1 py-1 overflow-y-auto ${c ? "items-center max-h-[60vh]" : "ml-5 max-h-80"}`}>
                {projects.map((p) => (
                  <NavLink
                    key={p.id}
                    to={`/projects/${p.id}`}
                    title={p.name}
                    className={({ isActive }) =>
                      c
                        ? `p-1.5 rounded-lg transition-colors ${isActive ? "bg-neutral-200 dark:bg-neutral-800" : "opacity-70 hover:opacity-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-900"}`
                        : `relative flex items-center gap-3 py-2 pl-6 pr-2 text-sm
                       before:absolute before:left-0 before:top-0 before:h-1/2 before:w-4 before:border-l before:border-b before:rounded-bl-lg
                       not-last:after:absolute not-last:after:left-0 not-last:after:top-1/2 not-last:after:-bottom-1 not-last:after:border-l not-last:after:border-neutral-300 dark:not-last:after:border-neutral-700 ${
                        isActive
                          ? "text-accent font-semibold before:border-accent"
                          : "text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white before:border-neutral-300 dark:before:border-neutral-700"
                      }`
                    }
                  >
                    <ProjectIcon name={p.name} src={p.icon} className="w-6 h-6 text-[0.625rem]" />
                    {!c && <span className="truncate">{p.name}</span>}
                  </NavLink>
                ))}
              </div>
            )}
            <button
              onClick={() => setCreating(true)}
              title="New project"
              aria-label="New project"
              className={`flex items-center justify-center gap-2 shrink-0 px-3 py-2 text-sm rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white hover:border-neutral-400 dark:hover:border-neutral-500 transition-colors cursor-pointer ${c ? "md:px-2" : "md:ml-5 md:mb-1"}`}
            >
              <Icon d="M12 5v14m-7-7h14" className="size-4" /><span className={hideIfC}>New project</span>
            </button>
            {user.role === "admin" && (
              <NavLink to="/users" title="Team" className={item(c)}><Icon d={ICONS.team} /><span className={hideIfC}>Team</span></NavLink>
            )}
            <NavLink to="/databases" title="Databases" className={item(c)}><Icon d={ICONS.database} /><span className={hideIfC}>Databases</span></NavLink>
            <NavLink to="/connect" title="Connect Claude" className={item(c)}><Icon d={ICONS.connect} /><span className={hideIfC}>Connect Claude</span></NavLink>
          </nav>
        </div>
      )}

      {user.approved && team.length > 0 && !c && (
        <div className="hidden md:flex flex-col gap-1 min-h-0">
          <p className="px-3 mb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
            Core team
          </p>
          <div className="flex flex-col overflow-y-auto">
            {team.map((m) => (
              <Link
                key={m.id}
                to={`/projects${id ? `/${id}` : ""}?assignee=${encodeURIComponent(m.name)}`}
                title={`${m.name}'s tasks`}
                className="flex items-center gap-3 px-3 py-1.5 rounded-xl text-sm text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-black dark:hover:text-white"
              >
                <Avatar name={m.name} src={m.profile_picture} />
                <span className="truncate">{m.name}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className={`hidden md:flex mt-auto items-center gap-3 rounded-xl ${c ? "flex-col p-0" : "p-2"}`}>
        <label title="Change your picture" className="cursor-pointer hover:opacity-80">
          <Avatar name={user.name} src={user.profile_picture} className="w-9 h-9 text-xs" />
          <input type="file" accept="image/*" hidden onChange={changePicture} />
        </label>
        <div className={`min-w-0 flex-1 ${hideIfC}`}>
          <p className="text-sm font-semibold truncate text-black dark:text-white">{user.name}</p>
          <p className="text-xs text-neutral-500 capitalize">{user.role}</p>
        </div>
        <ThemeButton />
        <button onClick={handleLogout} title="Logout" className="p-2 rounded-full text-neutral-500 dark:text-neutral-400 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
          <Icon d={ICONS.logout} />
        </button>
      </div>
    </aside>
    {/* Outside the sidebar, which is its own layer and would put the window under the page. */}
    {creating && (
      <CreateProjectModal
        onClose={() => setCreating(false)}
        onCreated={(p) => {
          window.dispatchEvent(new Event("projects-changed"));
          navigate(`/projects/${p.id}`);
        }}
      />
    )}
    </>
  );
}
