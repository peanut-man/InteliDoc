const statusStyles = {
  completed: "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200",
  processing: "bg-amber-100 text-amber-700 ring-1 ring-amber-200",
  failed: "bg-rose-100 text-rose-700 ring-1 ring-rose-200"
};

const statusDotStyles = {
  completed: "bg-emerald-500",
  processing: "bg-amber-500",
  failed: "bg-rose-500"
};

function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase();
  const classes = statusStyles[normalized] || "bg-slate-100 text-slate-700";
  const dotClasses = statusDotStyles[normalized] || "bg-slate-500";

  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${classes}`}>
      <span className={`h-2 w-2 rounded-full ${dotClasses}`} />
      {normalized}
    </span>
  );
}

export default StatusBadge;