import Avatar from "./Avatar";

// Uploaded icon (projects.icon), else the app icon copied from the project's repo into public/projects/, else initials.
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

export default function ProjectIcon({ name, src, className = "w-5 h-5 text-[9px]" }) {
  src ||= ICONS[name.toLowerCase()];
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded-md object-cover`} />
  ) : (
    <Avatar name={name} className={`${className} rounded-md!`} />
  );
}
