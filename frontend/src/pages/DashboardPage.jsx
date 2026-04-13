import { useEffect, useMemo, useState } from "react";

import MetricCard from "../components/MetricCard.jsx";
import { fetchDocuments } from "../services/api.js";

function DashboardPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetchDocuments();
        setDocuments(response.data || []);
      } catch (requestError) {
        setError(requestError.response?.data?.message || requestError.message || "Unable to load metrics.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  const metrics = useMemo(() => {
    const total = documents.length;
    const completed = documents.filter((doc) => doc.status === "completed").length;
    const failed = documents.filter((doc) => doc.status === "failed").length;
    const avgProcessingTime =
      total > 0
        ? documents.reduce((sum, doc) => sum + Number(doc.processing_time || 0), 0) / total
        : 0;
    const successRate = total > 0 ? (completed / total) * 100 : 0;

    return {
      total,
      completed,
      failed,
      avgProcessingTime,
      successRate
    };
  }, [documents]);

  if (loading) {
    return <p className="rounded-xl bg-white p-5 text-sm text-slate-600 shadow-panel">Loading dashboard metrics...</p>;
  }

  if (error) {
    return <p className="rounded-xl bg-rose-50 p-5 text-sm text-rose-700 shadow-panel">{error}</p>;
  }

  return (
    <section className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total Documents" value={metrics.total} hint="Processed and pending invoices" />
        <MetricCard label="Success Rate" value={`${metrics.successRate.toFixed(1)}%`} hint="Completed / total" />
        <MetricCard label="Average Processing Time" value={`${metrics.avgProcessingTime.toFixed(2)}s`} hint="Based on persisted processing_time" />
        <MetricCard label="Failed Documents" value={metrics.failed} hint="Need manual review or reprocess" />
      </div>

      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <h3 className="font-display text-xl text-ink">Overview</h3>
        <p className="mt-2 text-sm text-slate-600">
          Completed: <span className="font-bold text-emerald-700">{metrics.completed}</span> / {metrics.total} invoices.
        </p>
      </article>
    </section>
  );
}

export default DashboardPage;