import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { BrainCircuit, Sparkles, AlertTriangle, Activity, TrendingDown, ShieldAlert } from "lucide-react";

const ICONS = { outbreak: Activity, stockout: TrendingDown, capacity: AlertTriangle, no_show: BrainCircuit, fraud: ShieldAlert };

export default function Insights() {
  const [insights, setInsights] = useState([]);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [logging, setLogging] = useState({});

  useEffect(() => {
    api.get("/insights").then((r) => setInsights(r.data));
  }, []);

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post("/ai/insight-summary");
      setSummary(r.data.summary);
    } finally { setBusy(false); }
  };

  const logRecommendation = async (ins) => {
    setLogging((s) => ({ ...s, [ins.id]: true }));
    try {
      await api.post(`/insights/${ins.id}/recommendation`, {
        note: `Operational action recorded for ${ins.type.replace("_", " ")} signal: ${ins.title}`,
      });
      setInsights((all) => all.map((i) => i.id === ins.id
        ? { ...i, recommendation_logged_at: new Date().toISOString() } : i));
      toast.success("Recommendation logged to the audit trail");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Could not log the recommendation.");
    } finally {
      setLogging((s) => ({ ...s, [ins.id]: false }));
    }
  };

  const grouped = insights.reduce((acc, i) => { (acc[i.type] = acc[i.type] || []).push(i); return acc; }, {});

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ AI Operations</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Predictive intelligence layer</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">No-show prediction, stock-out forecasts, overcrowding signals, billing anomalies, outbreak detection — built for the Director-General's morning brief.</p>
        </div>
        <button className="btn-ink" onClick={run} disabled={busy} data-testid="ai-brief-btn"><Sparkles size={14} /> {busy ? "Briefing…" : "Generate executive brief"}</button>
      </div>

      {summary && (
        <div className="frame-ink p-6 rise" data-testid="ai-brief-card">
          <div className="eyebrow text-[#9EA89B] mb-3 flex items-center gap-2"><BrainCircuit size={12} /> Executive brief · {new Date().toLocaleDateString('en-ZA')}</div>
          <div className="text-[#F5F4EE] whitespace-pre-line font-display text-lg leading-relaxed">{summary}</div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          ["outbreak", "Outbreak signals"],
          ["stockout", "Stock-out forecasts"],
          ["capacity", "Capacity alerts"],
          ["no_show", "No-show prediction"],
          ["fraud", "Fraud anomalies"],
        ].map(([k, l]) => {
          const Icon = ICONS[k];
          return (
            <div key={k} className="frame p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="eyebrow">{l}</span>
                <Icon size={14} className="text-[color:var(--accent)]" />
              </div>
              <div className="kpi-num">{(grouped[k] || []).length}</div>
              <div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-2">active</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {insights.map((ins) => {
          const Icon = ICONS[ins.type] || BrainCircuit;
          return (
            <div key={ins.id} className="frame p-6 rise" data-testid={`insight-card-${ins.id}`}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <Icon size={18} className="text-[color:var(--accent)]" />
                  <div>
                    <div className="eyebrow">{ins.type.replace("_", " ")} · {ins.region}</div>
                    <div className="font-display text-xl font-semibold mt-1">{ins.title}</div>
                  </div>
                </div>
                <StatusPill status={ins.severity}>{ins.severity}</StatusPill>
              </div>
              <p className="text-sm text-[color:var(--ink-2)] leading-relaxed">{ins.body}</p>
              <div className="ruler my-4" />
              <div className="flex justify-between items-center gap-3 flex-wrap text-[11px] mono text-[color:var(--muted)]">
                <span>Detected {new Date(ins.created_at).toLocaleString('en-ZA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                {ins.recommendation_logged_at ? (
                  <span className="text-[color:var(--accent)]" data-testid={`insight-logged-${ins.id}`}>Logged {new Date(ins.recommendation_logged_at).toLocaleDateString('en-ZA')}</span>
                ) : (
                  <button className="text-[color:var(--accent)] hover:underline" onClick={() => logRecommendation(ins)} disabled={logging[ins.id]} data-testid={`insight-log-${ins.id}`}>
                    {logging[ins.id] ? "Logging…" : "Log recommendation →"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
