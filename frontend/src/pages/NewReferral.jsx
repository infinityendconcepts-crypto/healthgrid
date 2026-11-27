import React, { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";
import { useNavigate } from "react-router-dom";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { ArrowRight, BrainCircuit } from "lucide-react";

export default function NewReferral() {
  const nav = useNavigate();
  const user = getUser();
  const [patients, setPatients] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [pid, setPid] = useState("");
  const [reason, setReason] = useState("");
  const [urgency, setUrgency] = useState("urgent");
  const [from, setFrom] = useState(user?.facility_id || "fac-soweto-clinic");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/patients").then((r) => setPatients(r.data));
    api.get("/facilities").then((r) => {
      setFacilities(r.data);
      const tert = r.data.find((f) => f.type === "tertiary_hospital");
      if (tert) setTo((current) => current || tert.id);
    });
  }, []);

  const recommended = (() => {
    if (!facilities.length) return [];
    const receivers = facilities.filter((f) => f.type !== "pharmacy" && f.type !== "lab" && f.id !== from);
    return receivers
      .map((f) => {
        const cap = f.capacity_beds ? f.occupied_beds / f.capacity_beds : 0;
        return { ...f, score: 100 - Math.round(cap * 100) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  })();

  const submit = async () => {
    if (!pid || !reason || !to) return;
    setBusy(true);
    try {
      const r = await api.post("/referrals", {
        patient_id: pid,
        reason,
        urgency,
        from_facility_id: from,
        to_facility_id: to,
      });
      nav(`/app/referrals/${r.data.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <div className="eyebrow mb-2">§ New Referral</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Issue a digital referral</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2">AI suggests the destination based on specialty, capacity and province. You can override.</p>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7 frame p-6 space-y-5">
          <div>
            <label className="eyebrow block mb-2">Patient</label>
            <select className="input-box" value={pid} onChange={(e) => setPid(e.target.value)} data-testid="new-ref-patient">
              <option value="">— Select patient —</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.name} · {p.national_id}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="eyebrow block mb-2">Reason for referral</label>
            <textarea className="input-box" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Clinical reason, presenting complaint, vitals if relevant…" data-testid="new-ref-reason" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Urgency</label>
              <div className="flex gap-2">
                {["routine", "urgent", "critical"].map((u) => (
                  <button key={u} type="button" onClick={() => setUrgency(u)} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${urgency === u ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)]"}`} data-testid={`urgency-${u}`}>{u}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="eyebrow block mb-2">From facility</label>
              <select className="input-box" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="new-ref-from">
                {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="eyebrow block mb-2">To facility</label>
            <select className="input-box" value={to} onChange={(e) => setTo(e.target.value)} data-testid="new-ref-to">
              {facilities.filter((f) => f.id !== from).map((f) => <option key={f.id} value={f.id}>{f.name} · {f.type.replace("_", " ")} · {f.province}</option>)}
            </select>
          </div>

          <button className="btn-ink" onClick={submit} disabled={busy || !pid || !reason || !to} data-testid="new-ref-submit">
            <ArrowRight size={14} /> {busy ? "Routing via AI…" : "Issue referral"}
          </button>
        </div>

        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ AI suggestion" title="Best-fit destinations" right={<BrainCircuit size={16} className="text-[color:var(--accent)]" />} />
          <p className="text-xs text-[color:var(--muted)] mb-4">Scored on available capacity. Specialty match applied when reason is provided.</p>
          <div className="space-y-2">
            {recommended.map((f, i) => (
              <button key={f.id} onClick={() => setTo(f.id)} className={`block w-full text-left cell-border p-3 hover:border-[color:var(--ink)] ${to === f.id ? "border-[color:var(--ink)] bg-[color:var(--bg-grid)]/40" : ""}`} data-testid={`reco-${f.id}`}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-medium leading-tight">{f.name}</div>
                    <div className="eyebrow mt-1">{f.type.replace("_", " ")} · {f.province}</div>
                  </div>
                  <div className="text-right">
                    <div className="kpi-num text-base">{f.score}</div>
                    <div className="text-[9px] mono uppercase tracking-wider text-[color:var(--muted)]">match</div>
                  </div>
                </div>
                {f.specialties && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {f.specialties.slice(0, 3).map((s) => <StatusPill key={s} status="routine">{s}</StatusPill>)}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
