function ValidationErrors({ errors = [], warnings = [] }) {
  const hasErrors = Array.isArray(errors) && errors.length > 0;
  const hasWarnings = Array.isArray(warnings) && warnings.length > 0;

  if (!hasErrors && !hasWarnings) {
    return <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">No validation issues found.</p>;
  }

  return (
    <div className="space-y-4">
      {hasErrors ? (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-rose-700">Errors</p>
          <ul className="space-y-2">
            {errors.map((error, index) => (
              <li key={`${error}-${index}`} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                {error}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasWarnings ? (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-700">Warnings</p>
          <ul className="space-y-2">
            {warnings.map((warning, index) => (
              <li key={`${warning}-${index}`} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default ValidationErrors;