import Avatar from "./Avatar";

// App icons copied from each project's repo into public/projects/. Projects without one get initials.
// ponytail: keyed by name; move to a projects.icon column if projects get renamed or added often.
const ICONS = {
  genius: "/projects/genius.png",
  waffar: "/projects/waffar.png",
  odeer: "/projects/odeer.png",
  brokerize: "/projects/brokerize.png",
  "amani ai": "/projects/amani-ai.svg",
  massari: "/projects/massari.png",
  gowork: "/projects/gowork.png",
  godzilla: "/projects/godzilla.png",
  aqary: "/projects/aqary.png",
};

export default function ProjectIcon({ name, className = "w-5 h-5 text-[9px]" }) {
  const src = ICONS[name.toLowerCase()];
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded-md object-cover`} />
  ) : (
    <Avatar name={name} className={`${className} rounded-md!`} />
  );
}
