function MetricCard({ label, value, hint }) {
  return (
    <article className="rounded-2xl border border-white/80 bg-white p-5 shadow-panel">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink">{value}</p>
      {hint ? <p className="mt-2 text-sm text-slate-500">{hint}</p> : null}
    </article>
  );
}

export default MetricCard;