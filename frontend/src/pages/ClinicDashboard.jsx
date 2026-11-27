import React, { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";
import { KpiCard, SectionTitle, StatusPill } from "@/components/Primitives";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Send, BrainCircuit, Stethoscope } from "lucide-react";

const FACILITY_BY_ROLE = { clinician: "fac-gsh", chw: "fac-soweto-clinic", clinic: "fac-soweto-clinic" };

export default function ClinicDashboard() {
  const navigate = useNavigate();
  const user = getUser();
  const fid = user?.facility_id || FACILITY_BY_ROLE[user?.role] || "fac-soweto-clinic";

  const [kpi, setKpi] = useState(null);
  const [patients, setPatients] = useState([]);
  const [referrals, setReferrals] = useState([]);

  // AI triage
  const [symptoms, setSymptoms] = useState("");
  const [age, setAge] = useState("");
  const [triage, setTriage] = useState(null);
  const [triageLoading, setTriageLoading] = useState(false);

  useEffect(() => {
    api.get(`/kpis/facility/${fid}`).then((r) => setKpi(r.data));
    api.get("/patients").then((r) => setPatients(r.data));
    api.get(`/referrals?facility_id=${fid}`).then((r) => setReferrals(r.data));
  }, [fid]);

  const runTriage = async () => {
    if (!symptoms.trim()) return;
    setTriageLoading(true);
    setTriage(null);
    try {
      const r = await api.post("/ai/triage", { symptoms, age: age ? parseInt(age) : null, vitals: {} });
      setTriage(r.data);
    } finally {
      setTriageLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Clinic Console · {user?.title}</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Today's roster.</h1>
      </div>

      {kpi && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard testId="clinic-kpi-queue" label="ER Queue" value={kpi.facility.er_queue} sub="now" />
          <KpiCard testId="clinic-kpi-out" label="Outgoing Referrals" value={kpi.outgoing_referrals} sub="last 30 days" />
          <KpiCard testId="clinic-kpi-stock" label="Low-Stock Items" value={kpi.low_stock_items} sub="<25% threshold" />
          <KpiCard testId="clinic-kpi-noshow" label="No-Show Forecast" value={kpi.predicted_no_shows_24h} sub="next 24h" />
        </div>
      )}

      <div className="grid grid-cols-12 gap-4">
        {/* AI triage */}
        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow="§ Bedside AI" title="Triage assistant" right={<Stethoscope size={18} className="text-[color:var(--accent)]" />} />
          <p className="text-sm text-[color:var(--muted)] mb-4">Describe presenting symptoms. AI suggests urgency + recommended facility type (conservative escalation).</p>
          <div className="space-y-3">
            <div>
              <label className="eyebrow block mb-2">Symptoms</label>
              <textarea className="input-box" rows={3} value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="e.g. 54yo M, sudden onset crushing chest pain, radiating to left arm, diaphoretic" data-testid="triage-symptoms" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="eyebrow block mb-2">Age</label>
                <input className="input-box" value={age} onChange={(e) => setAge(e.target.value)} placeholder="54" data-testid="triage-age" />
              </div>
              <div className="flex items-end">
                <button onClick={runTriage} disabled={triageLoading} className="btn-ink w-full justify-center" data-testid="triage-run-btn">
                  <BrainCircuit size={14} /> {triageLoading ? "Analysing…" : "Run Triage"}
                </button>
              </div>
            </div>
          </div>

          {triage && (
            <div className="mt-6 frame-ink p-5 rise" data-testid="triage-result">
              <div className="flex items-center justify-between mb-3">
                <div className="eyebrow text-[#9EA89B]">AI verdict</div>
                <StatusPill status={triage.urgency}>{triage.urgency}</StatusPill>
              </div>
              <div className="font-display text-lg text-[#F5F4EE] leading-snug mb-3">{triage.rationale}</div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="eyebrow text-[#9EA89B] mb-2">Recommended</div>
                  <div className="text-[#F5F4EE]">{(triage.recommended_facility_type || "").replace("_", " ")}</div>
                </div>
                <div>
                  <div className="eyebrow text-[#9EA89B] mb-2">Red flags</div>
                  <ul className="text-[#C3BFB1] space-y-1">
                    {(triage.red_flags || []).slice(0, 4).map((r, i) => <li key={i}>· {r}</li>)}
                  </ul>
                </div>
              </div>
              {triage.suggested_actions && (
                <div className="mt-4 pt-4 border-t border-[#1E2F37]">
                  <div className="eyebrow text-[#9EA89B] mb-2">Next steps</div>
                  <ol className="text-xs text-[#C3BFB1] space-y-1 list-decimal pl-4">
                    {triage.suggested_actions.map((a, i) => <li key={i}>{a}</li>)}
                  </ol>
                </div>
              )}
              <button className="btn-outline mt-5 text-[#F5F4EE] border-[#C3BFB1]" onClick={() => navigate("/app/referrals/new")} data-testid="triage-to-referral">
                <Send size={13} /> Create referral
              </button>
            </div>
          )}
        </div>

        {/* My patients */}
        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ Patient roster" title="Active patients" right={<Link to="/app/patients" className="text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline">All →</Link>} />
          <div className="space-y-2">
            {patients.slice(0, 8).map((p) => (
              <Link to={`/app/patients/${p.id}`} key={p.id} className="block cell-border p-3 hover:border-[color:var(--ink)]" data-testid={`roster-pat-${p.id}`}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-medium">{p.name}</div>
                    <div className="text-[11px] mono text-[color:var(--muted)]">{p.national_id}</div>
                  </div>
                  <span className="text-[10px] mono text-[color:var(--muted)]">{p.province}</span>
                </div>
                {p.conditions?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {p.conditions.map((c) => <span key={c} className="pill pill-neutral text-[9px]">{c}</span>)}
                  </div>
                )}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* My referrals */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Outgoing" title="My referrals" right={
          <button onClick={() => navigate("/app/referrals/new")} className="btn-ink" data-testid="new-referral-btn">
            <Plus size={13} /> New Referral
          </button>
        } />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">ID</th>
                <th className="pb-3 pr-4">Patient</th>
                <th className="pb-3 pr-4">Destination</th>
                <th className="pb-3 pr-4">Urgency</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {referrals.filter((r) => r.from_facility_id === fid).slice(0, 6).map((r) => (
                <tr key={r.id} className="border-t cursor-pointer hover:bg-[color:var(--bg-grid)]/30" style={{ borderColor: "var(--line)" }} onClick={() => navigate(`/app/referrals/${r.id}`)} data-testid={`my-ref-${r.id}`}>
                  <td className="py-3 pr-4 mono text-xs">{r.id}</td>
                  <td className="py-3 pr-4">{r.patient_name}</td>
                  <td className="py-3 pr-4 text-xs">{r.to_facility_name}</td>
                  <td className="py-3 pr-4"><StatusPill status={r.urgency} /></td>
                  <td className="py-3"><StatusPill status={r.status}>{r.status.replace("_", " ")}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
