import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

import MetricCard from "../components/MetricCard.jsx";
import { fetchMetrics } from "../services/api.js";

const statusColors = {
  Completed: "#10b981",
  Failed: "#f43f5e",
  Processing: "#f59e0b"
};

function DashboardPage() {
  const [metricsData, setMetricsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetchMetrics();
        setMetricsData(response.data || null);
      } catch (requestError) {
        setError(requestError.response?.data?.message || requestError.message || "Unable to load metrics.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  const metrics = useMemo(() => {
    if (!metricsData) {
      return {
        total: 0,
        completed: 0,
        failed: 0,
        processing: 0,
        avgProcessingTime: 0,
        successRate: 0,
        statusDistribution: [],
        errorDistribution: []
      };
    }

    return {
      total: Number(metricsData.total_documents || 0),
      completed: Number(metricsData.completed_documents || 0),
      failed: Number(metricsData.failed_documents || 0),
      processing: Number(metricsData.processing_documents || 0),
      avgProcessingTime: Number(metricsData.avg_processing_time || 0),
      successRate: Number(metricsData.success_rate || 0),
      statusDistribution: Array.isArray(metricsData.status_distribution) ? metricsData.status_distribution : [],
      errorDistribution: Array.isArray(metricsData.error_distribution) ? metricsData.error_distribution : []
    };
  }, [metricsData]);

  if (loading) {
    return <p className="rounded-xl bg-white p-5 text-sm text-slate-600 shadow-panel">Loading dashboard metrics...</p>;
  }

  if (error) {
    return <p className="rounded-xl bg-rose-50 p-5 text-sm text-rose-700 shadow-panel">{error}</p>;
  }

  return (
    <section className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total Documents" value={metrics.total} hint="All processed and queued invoices" />
        <MetricCard label="Success Rate" value={`${metrics.successRate.toFixed(1)}%`} hint="Completed vs total processed" />
        <MetricCard label="Average Processing Time" value={`${metrics.avgProcessingTime.toFixed(2)}s`} hint="Based on persisted processing_time" />
        <MetricCard label="Failed Documents" value={metrics.failed} hint="Require manual review or rollback" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-xl text-ink">Success Rate</h3>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {metrics.completed}/{metrics.total} completed
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={metrics.statusDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  innerRadius={55}
                  label
                >
                  {metrics.statusDistribution.map((entry) => (
                    <Cell key={entry.name} fill={statusColors[entry.name] || "#64748b"} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-xl text-ink">Error Distribution</h3>
            <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">Top categories</span>
          </div>

          {metrics.errorDistribution.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">No validation errors recorded yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.errorDistribution} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={60} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#f43f5e" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

export default DashboardPage;