const statusStyles = {
  completed: "bg-emerald-100 text-emerald-700",
  processing: "bg-amber-100 text-amber-700",
  failed: "bg-rose-100 text-rose-700"
};

function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase();
  const classes = statusStyles[normalized] || "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${classes}`}>
      {normalized}
    </span>
  );
}

export default StatusBadge;