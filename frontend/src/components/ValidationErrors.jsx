function ValidationErrors({ errors = [] }) {
  if (!errors.length) {
    return <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">No validation issues found.</p>;
  }

  return (
    <ul className="space-y-2">
      {errors.map((error, index) => (
        <li key={`${error}-${index}`} className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </li>
      ))}
    </ul>
  );
}

export default ValidationErrors;