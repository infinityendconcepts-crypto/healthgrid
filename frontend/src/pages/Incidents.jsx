import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill, KpiCard } from "@/components/Primitives";
import { Plus, X } from "lucide-react";

const STATUS_FLOW = ["open", "triage", "resolved", "closed"];

export default function Incidents() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", severity: "medium", category: "clinical", facility_id: "", patient_id: "" });

  const load = () => api.get("/incidents").then((r) => setItems(r.data));
  useEffect(() => { load(); }, []);

  const rows = items.filter((i) => filter === "all" || i.status === filter);
  const counts = STATUS_FLOW.reduce((acc, s) => ({ ...acc, [s]: items.filter((i) => i.status === s).length }), {});

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.post("/incidents", { ...form, title: form.title.trim(), description: form.description.trim(), facility_id: form.facility_id || null, patient_id: form.patient_id || null });
      toast.success(`Incident ${r.data.id} opened`);
      setCreating(false);
      setForm({ title: "", description: "", severity: "medium", category: "clinical", facility_id: "", patient_id: "" });
      load();
    } catch (err) {
      setError(err.response?.data?.detail || "Could not open the incident.");
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (id, status) => {
    setError("");
    try {
      await api.patch(`/incidents/${id}`, { status });
      toast.success(`Incident moved to ${status}`);
      load();
    } catch (err) {
      const message = err.response?.data?.detail || "Could not update the incident.";
      setError(message);
      toast.error(message);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Medico-Legal Incidents</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Incident register</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Clinical, medication, equipment and data incidents. Every status transition is recorded against the actor in the audit trail.</p>
        </div>
        <button className="btn-ink" onClick={() => setCreating(true)} data-testid="open-incident-btn"><Plus size={13} /> Open incident</button>
      </div>

      {error && <div className="frame p-4 text-sm pill pill-critical wrap-anywhere" data-testid="incident-error">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {STATUS_FLOW.map((s) => (
          <KpiCard key={s} testId={`inc-kpi-${s}`} label={s} value={counts[s] || 0} />
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {["all", ...STATUS_FLOW].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${filter === s ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"}`} data-testid={`inc-filter-${s}`}>{s}</button>
        ))}
      </div>

      <div className="space-y-3">
        {rows.map((i) => (
          <div key={i.id} className="frame p-5" data-testid={`incident-${i.id}`}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className="text-[11px] mono text-[color:var(--muted)]">{i.id}</span>
                  <StatusPill status={i.severity === "critical" || i.severity === "high" ? "critical" : i.severity === "medium" ? "urgent" : "routine"}>{i.severity}</StatusPill>
                  <span className="pill pill-neutral">{i.category}</span>
                </div>
                <div className="font-display text-lg font-semibold">{i.title}</div>
                <div className="text-sm text-[color:var(--ink-2)] mt-1 leading-relaxed">{i.description}</div>
                <div className="text-[11px] mono text-[color:var(--muted)] mt-2">
                  Opened {new Date(i.opened_at).toLocaleString("en-ZA")} · {i.actor}
                  {i.facility_id && ` · facility ${i.facility_id}`}
                  {i.patient_id && ` · patient ${i.patient_id}`}
                </div>
              </div>
              <div className="flex flex-col gap-2 items-end">
                <StatusPill status={i.status === "open" ? "critical" : i.status === "triage" ? "urgent" : "routine"}>{i.status}</StatusPill>
                <div className="flex gap-1">
                  {i.status !== "closed" && (
                    <button onClick={() => updateStatus(i.id, STATUS_FLOW[STATUS_FLOW.indexOf(i.status) + 1])} className="text-[9px] mono uppercase tracking-wider border border-[color:var(--line)] px-2 py-1 hover:border-[color:var(--ink)]" data-testid={`inc-to-${STATUS_FLOW[STATUS_FLOW.indexOf(i.status) + 1]}-${i.id}`}>
                      → {STATUS_FLOW[STATUS_FLOW.indexOf(i.status) + 1]}
                    </button>
                  )}
                  {i.status === "closed" && <span className="text-[9px] mono text-[color:var(--muted)]">closed · audit retained</span>}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {creating && (
        <div className="fixed inset-0 z-50 bg-[color:var(--ink)]/70 flex items-center justify-center p-4" onClick={() => setCreating(false)}>
          <form className="frame p-6 max-w-xl w-full" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
            <div className="flex justify-between items-center mb-4">
              <div>
                <div className="eyebrow">§ New incident</div>
                <div className="font-display text-2xl font-semibold mt-1">Open a medico-legal incident</div>
              </div>
              <button type="button" onClick={() => setCreating(false)} className="text-[color:var(--muted)]" data-testid="close-incident-form"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              <div><label className="eyebrow block mb-1">Title</label><input className="input-box" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="inc-title" /></div>
              <div><label className="eyebrow block mb-1">Description</label><textarea className="input-box" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} data-testid="inc-desc" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="eyebrow block mb-1">Severity</label>
                  <select className="input-box" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} data-testid="inc-severity">
                    {["low", "medium", "high", "critical"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="eyebrow block mb-1">Category</label>
                  <select className="input-box" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} data-testid="inc-category">
                    {["clinical", "medication", "equipment", "data", "other"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="eyebrow block mb-1">Facility ID (opt.)</label><input className="input-box" value={form.facility_id} onChange={(e) => setForm({ ...form, facility_id: e.target.value })} placeholder="fac-chb" data-testid="inc-facility" /></div>
                <div><label className="eyebrow block mb-1">Patient ID (opt.)</label><input className="input-box" value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} placeholder="pat-001" data-testid="inc-patient" /></div>
              </div>
            </div>
            {error && <div className="pill pill-critical mt-4 wrap-anywhere" data-testid="incident-form-error">{error}</div>}
            <button type="submit" className="btn-ink mt-5" disabled={busy} data-testid="submit-incident">{busy ? "Opening…" : "Open incident →"}</button>
          </form>
        </div>
      )}
    </div>
  );
}
