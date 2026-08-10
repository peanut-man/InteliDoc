import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import ConfidenceBar from "../components/ConfidenceBar.jsx";
import LineItemsTable from "../components/LineItemsTable.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import ValidationErrors from "../components/ValidationErrors.jsx";
import { fetchDocumentById, reprocessDocument, updateDocument } from "../services/api.js";

const editableFields = ["vendor_name", "invoice_number", "invoice_date", "currency", "total_amount", "tax_amount"];

function DocumentDetailPage() {
  const { id } = useParams();
  const [document, setDocument] = useState(null);
  const [form, setForm] = useState({});
  const [lineItems, setLineItems] = useState([]);
  const [promptVersion, setPromptVersion] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadDocument = useCallback(async () => {
    try {
      const response = await fetchDocumentById(id);
      const payload = response.data;

      setDocument(payload);
      setForm({
        vendor_name: payload?.extracted_data?.vendor_name || "",
        invoice_number: payload?.extracted_data?.invoice_number || "",
        invoice_date: payload?.extracted_data?.invoice_date || "",
        currency: payload?.extracted_data?.currency || "",
        total_amount: payload?.extracted_data?.total_amount ?? 0,
        tax_amount: payload?.extracted_data?.tax_amount ?? 0
      });
      setLineItems(payload?.extracted_data?.line_items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Failed to load document.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDocument();
  }, [loadDocument]);

  useEffect(() => {
    if (document?.status !== "processing") {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const response = await fetchDocumentById(id);
        const payload = response.data;
        if (payload?.status !== "processing") {
          clearInterval(interval);
          setDocument(payload);
          setForm({
            vendor_name: payload?.extracted_data?.vendor_name || "",
            invoice_number: payload?.extracted_data?.invoice_number || "",
            invoice_date: payload?.extracted_data?.invoice_date || "",
            currency: payload?.extracted_data?.currency || "",
            total_amount: payload?.extracted_data?.total_amount ?? 0,
            tax_amount: payload?.extracted_data?.tax_amount ?? 0
          });
          setLineItems(payload?.extracted_data?.line_items || []);
        } else {
          setDocument(payload);
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [document?.status, id]);

  const extractedData = useMemo(
    () => ({
      ...form,
      total_amount: Number(form.total_amount),
      tax_amount: Number(form.tax_amount),
      line_items: lineItems
    }),
    [form, lineItems]
  );

  const onFieldChange = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const isFieldDirty = (field) => {
    const currentValue = form[field] ?? "";
    const originalValue = document?.extracted_data?.[field] ?? "";
    return String(currentValue) !== String(originalValue);
  };

  const handleSave = async () => {
    if (!document) {
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await updateDocument(document._id, { extracted_data: extractedData });
      setDocument(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Failed to save corrections.");
    } finally {
      setSaving(false);
    }
  };

  const handleInlineSave = async (field) => {
    if (!document) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = { extracted_data: { [field]: extractedData[field] } };
      const response = await updateDocument(document._id, payload);
      const updatedDoc = response.data;
      setDocument(updatedDoc);
      setForm((current) => ({
        ...current,
        [field]: updatedDoc?.extracted_data?.[field] ?? current[field]
      }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || `Failed to save ${field}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    if (!document) {
      return;
    }
    setSaving(true);
    setError("");
    try {
      await reprocessDocument(document._id, promptVersion || undefined);
      await loadDocument();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Reprocess failed.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="rounded-xl bg-white p-5 text-sm text-slate-600 shadow-panel">Loading document...</p>;
  }

  if (!document) {
    return <p className="rounded-xl bg-rose-50 p-5 text-sm text-rose-700 shadow-panel">Document not found.</p>;
  }

  return (
    <section className="space-y-4">
      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl text-ink">Document Detail</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">{document._id}</p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={document.status} />
            <span className="rounded-full bg-mist px-3 py-1 text-xs font-semibold text-slate-700">
              Source: {document.extracted_data?.extraction_source || "-"}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <ConfidenceBar score={document.confidence_score ?? 0} />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {editableFields.map((field) => (
            <div key={field} className="text-sm font-semibold text-slate-600">
              <label>{field}</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  value={form[field] ?? ""}
                  onChange={(event) => onFieldChange(field, event.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
                <button
                  type="button"
                  onClick={() => handleInlineSave(field)}
                  disabled={saving || !isFieldDirty(field)}
                  className="rounded-lg bg-ink px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Save
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-ink px-4 py-2 text-sm font-bold text-white disabled:opacity-70"
          >
            Save Manual Corrections
          </button>

          <input
            value={promptVersion}
            onChange={(event) => setPromptVersion(event.target.value)}
            placeholder="Prompt version (optional)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />

          <button
            type="button"
            onClick={handleReprocess}
            disabled={saving}
            className="rounded-xl bg-coral px-4 py-2 text-sm font-bold text-white disabled:opacity-70"
          >
            Reprocess with AI
          </button>
        </div>

        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
      </article>

      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <h3 className="mb-3 font-display text-xl text-ink">Line Items</h3>
        <LineItemsTable items={lineItems} editable onChange={setLineItems} />
      </article>

      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <h3 className="mb-3 font-display text-xl text-ink">Validation Errors</h3>
        <ValidationErrors
          errors={document.validation?.errors || []}
          warnings={document.validation?.warnings || []}
        />
      </article>
    </section>
  );
}

export default DocumentDetailPage;