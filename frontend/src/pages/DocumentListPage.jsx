import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import ConfidenceBar from "../components/ConfidenceBar.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { fetchDocuments } from "../services/api.js";

function DocumentListPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetchDocuments();
        setDocuments(response.data || []);
      } catch (requestError) {
        setError(requestError.response?.data?.message || requestError.message || "Failed to fetch documents.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  if (loading) {
    return <p className="rounded-xl bg-white p-5 text-sm text-slate-600 shadow-panel">Loading documents...</p>;
  }

  if (error) {
    return <p className="rounded-xl bg-rose-50 p-5 text-sm text-rose-700 shadow-panel">{error}</p>;
  }

  return (
    <section className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">Documents</h2>
        <p className="text-sm text-slate-500">Total: {documents.length}</p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3">Document ID</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Confidence</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((document) => (
              <tr key={document._id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-mono text-xs text-slate-700">{document._id}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={document.status} />
                </td>
                <td className="px-4 py-3">
                  <div className="min-w-40">
                    <ConfidenceBar score={document.confidence_score ?? 0} compact />
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-500">{document.created_at ? new Date(document.created_at).toLocaleString() : "-"}</td>
                <td className="px-4 py-3">
                  <Link className="rounded-lg bg-ink px-3 py-2 text-xs font-bold text-white" to={`/documents/${document._id}`}>
                    View Details
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default DocumentListPage;