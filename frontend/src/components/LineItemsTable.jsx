function LineItemsTable({ items, editable = false, onChange }) {
  const safeItems = Array.isArray(items) ? items : [];
  const grandTotal = safeItems.reduce((sum, item) => sum + (Number(item.line_total) || 0), 0);

  const updateItem = (index, field, value) => {
    if (!onChange) {
      return;
    }

    const updated = safeItems.map((item, i) => {
      if (i !== index) {
        return item;
      }
      return {
        ...item,
        [field]: field === "description" ? value : Number(value)
      };
    });

    onChange(updated);
  };

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-4 py-3">Description</th>
            <th className="px-4 py-3">Quantity</th>
            <th className="px-4 py-3">Unit Price</th>
            <th className="px-4 py-3">Line Total</th>
          </tr>
        </thead>
        <tbody>
          {safeItems.length === 0 ? (
            <tr>
              <td className="px-4 py-4 text-slate-500" colSpan={4}>
                No line items available.
              </td>
            </tr>
          ) : (
            safeItems.map((item, index) => (
              <tr key={index} className="border-t border-slate-100 even:bg-slate-50/50">
                <td className="px-4 py-3">
                  {editable ? (
                    <input
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-ink focus:outline-none"
                      value={item.description || ""}
                      onChange={(event) => updateItem(index, "description", event.target.value)}
                    />
                  ) : (
                    item.description || "-"
                  )}
                </td>
                <td className="px-4 py-3">
                  {editable ? (
                    <input
                      type="number"
                      className="w-28 rounded-lg border border-slate-300 px-3 py-2 focus:border-ink focus:outline-none"
                      value={item.quantity ?? 0}
                      onChange={(event) => updateItem(index, "quantity", event.target.value)}
                    />
                  ) : (
                    item.quantity ?? 0
                  )}
                </td>
                <td className="px-4 py-3">
                  {editable ? (
                    <input
                      type="number"
                      step="0.01"
                      className="w-28 rounded-lg border border-slate-300 px-3 py-2 focus:border-ink focus:outline-none"
                      value={item.unit_price ?? 0}
                      onChange={(event) => updateItem(index, "unit_price", event.target.value)}
                    />
                  ) : (
                    item.unit_price ?? 0
                  )}
                </td>
                <td className="px-4 py-3">
                  {editable ? (
                    <input
                      type="number"
                      step="0.01"
                      className="w-28 rounded-lg border border-slate-300 px-3 py-2 focus:border-ink focus:outline-none"
                      value={item.line_total ?? 0}
                      onChange={(event) => updateItem(index, "line_total", event.target.value)}
                    />
                  ) : (
                    item.line_total ?? 0
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-700">
            <td className="px-4 py-3" colSpan={3}>
              Grand Total
            </td>
            <td className="px-4 py-3">{grandTotal.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default LineItemsTable;