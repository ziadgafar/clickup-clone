import { useState } from "react";
import Avatar from "./Avatar";

// Native <select> can't show avatars, hence this small listbox.
// value: "" = all, "-" = unassigned, otherwise a name. pictures: { name: profile picture url }.
export default function AssigneePicker({ value, onChange, people, me, pictures = {}, className = "" }) {
  const [open, setOpen] = useState(false);
  const label = (v) =>
    v === "" ? "All assignees" : v === "-" ? "Unassigned" : v === me ? `${v} (me)` : v;
  const options = ["", "-", ...people];

  return (
    <div
      className={`relative ${className}`}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full h-10 flex items-center gap-2 px-3 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm cursor-pointer"
      >
        {value && value !== "-" && <Avatar name={value} src={pictures[value]} className="w-5 h-5 text-[0.5625rem]" />}
        <span className="truncate">{label(value)}</span>
        <span
          aria-hidden="true"
          className={`ml-auto size-2 border-r-[1.5px] border-b-[1.5px] border-neutral-400 transition-transform ${
            open ? "translate-y-1/4 -rotate-135" : "-translate-y-1/4 rotate-45"
          }`}
        />
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute z-20 mt-1 w-full min-w-48 max-h-72 overflow-y-auto p-1 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-[0_10px_30px_-10px_rgb(0_0_0/0.25)]"
        >
          {options.map((v) => (
            <li key={v}>
              <button
                type="button"
                role="option"
                aria-selected={v === value}
                onClick={() => {
                  onChange(v);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                  v === value
                    ? "font-semibold text-accent"
                    : "text-neutral-600 dark:text-neutral-300 hover:text-black dark:hover:text-white"
                }`}
              >
                {v && v !== "-" ? (
                  <Avatar name={v} src={pictures[v]} className="w-5 h-5 text-[0.5625rem]" />
                ) : (
                  <span className="w-5" />
                )}
                <span className="truncate">{label(v)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
