function ConfidenceBar({ score = 0, compact = false }) {
  const safeScore = Math.max(0, Math.min(100, Number(score) || 0));

  const tone =
    safeScore >= 85
      ? "bg-emerald-500"
      : safeScore >= 60
        ? "bg-amber-500"
        : "bg-rose-500";

  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold">Confidence</span>
        <span className="font-mono">{safeScore.toFixed(2)}%</span>
      </div>
      <div className={`w-full overflow-hidden rounded-full bg-slate-200 ${compact ? "h-2" : "h-2.5"}`}>
        <div
          className={`${tone} h-full rounded-full transition-all duration-500`}
          style={{ width: `${safeScore}%` }}
        />
      </div>
    </div>
  );
}

export default ConfidenceBar;
