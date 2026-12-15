import { useEffect, useRef } from "react";
import { group, STATUS, words } from "./lib";

export const Chip = ({ kind, children }) => <span className={`chip ${kind}`}>{children}</span>;
export function StatusChip({ status }) {
  const g = group(status);
  return <Chip kind={{ ok: "ok", paused: "warn", bad: "bad", other: "plain" }[g]}>{g === "other" ? words(status) : STATUS[g]}</Chip>;
}

export function Panel({ title, sub, close, children }) {
  const d = useRef(null);
  useEffect(() => { d.current?.showModal(); }, []);
  return <dialog ref={d} aria-labelledby="dt" onClose={close} onClick={e => { if (e.target === d.current)
    d.current?.close(); }}>
  <div className="in">
    <div className="top"><div><h2 id="dt">{title}</h2><p className="muted">{sub}</p></div><button className="btn" onClick={() => d.current?.close()}>Close</button></div>
    {children}
  </div>
  </dialog>;
}

export const Skeleton = ({ w = "100%", h = 14 }) => <span className="skeleton" style={{ width: w, height: h }}/>;
export const Loading = () => <div role="status" aria-label="Loading your projects">
  <div className="tools"><Skeleton h={40}/></div>
  <div className="grid">{Array.from({ length: 6 }, (_, i) => <div className="tile" key={i}>
  <div className="tilehead"><span className="skeleton round"/><div className="tiletext"><Skeleton w="55%" h={16}/><Skeleton w="75%"/></div><Skeleton w={66} h={24}/></div>
  <div className="who"><Skeleton w={44}/><Skeleton w="80%"/><Skeleton w={44}/><Skeleton w="70%"/></div></div>)}</div>
</div>;
