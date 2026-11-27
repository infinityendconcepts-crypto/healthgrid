import React, { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useParams, useNavigate } from "react-router-dom";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { ArrowLeft, ShieldCheck, FileText, Pencil } from "lucide-react";

const TYPE_LABEL = {
  consultation: "Consultation",
  lab_result: "Lab Result",
  prescription: "Prescription",
  admission: "Admission",
  vitals: "Vitals",
};

const FHIR_PILL = {
  consultation: "Encounter",
  lab_result: "Observation",
  prescription: "MedicationRequest",
  admission: "Encounter",
  vitals: "Observation",
};

export default function PatientDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [p, setP] = useState(null);
  const [tab, setTab] = useState("timeline");

  const load = useCallback(() => api.get(`/patients/${id}`).then((r) => setP(r.data)), [id]);
  useEffect(() => { load(); }, [load]);

  if (!p) return null;

  const toggleConsent = async () => {
    await api.post(`/patients/${id}/consent`, { patient_id: id, granted: !p.consent_data_share });
    load();
  };

  return (
    <div className="space-y-8">
      <button onClick={() => nav(-1)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="patient-back-btn">
        <ArrowLeft size={12} /> Back
      </button>

      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Patient · {p.id}</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight" data-testid="patient-name">{p.name}</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 mono">{p.national_id} · DOB {p.dob} · {p.gender} · {p.province}</p>
          {p.phone && <p className="text-xs text-[color:var(--muted)] mt-1 mono">+27 ** *** {String(p.phone).replace(/\D/g, "").slice(-4)}</p>}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => nav(`/app/patients/${id}/edit`)} className="btn-outline" data-testid="edit-patient-btn">
            <Pencil size={13} /> Edit record
          </button>
          <button onClick={toggleConsent} className={`btn-outline ${p.consent_data_share ? "" : "border-[color:var(--critical)] text-[color:var(--critical)]"}`} data-testid="toggle-consent-btn">
            <ShieldCheck size={13} /> Consent {p.consent_data_share ? "granted" : "revoked"}
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="frame p-4"><div className="eyebrow mb-1">Encounters</div><div className="kpi-num">{p.encounters?.length || 0}</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Facilities seen</div><div className="kpi-num">{new Set((p.encounters || []).map((e) => e.facility_id)).size}</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Conditions</div><div className="kpi-num">{(p.conditions || []).length}</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Allergies</div><div className="kpi-num">{(p.allergies || []).length}</div></div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1">
        {[["timeline", "Longitudinal Timeline"], ["fhir", "FHIR Resources"], ["meta", "Demographics & Care"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-[11px] mono uppercase tracking-wider border ${tab === k ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"}`} data-testid={`tab-${k}`}>{l}</button>
        ))}
      </div>

      {tab === "timeline" && (
        <div className="frame p-6">
          <SectionTitle eyebrow="§ Cross-facility journey" title="Aggregated patient timeline" />
          {(!p.encounters || p.encounters.length === 0) && (
            <div className="cell-border p-6 text-center mt-4" data-testid="patient-empty-timeline">
              <div className="font-display text-lg font-semibold">No encounters recorded yet</div>
              <p className="text-xs text-[color:var(--muted)] mt-2 leading-relaxed">
                This record was just created. Encounters and results will appear here as the patient is seen at connected facilities.
              </p>
              <button onClick={() => nav("/app/referrals/new")} className="btn-outline mt-4 mx-auto">Issue a referral →</button>
            </div>
          )}
          <div className="tl-rail space-y-6">
            {p.encounters?.map((e, i) => (
              <div key={e.id} className="tl-node done">
                <div className="flex items-start justify-between flex-wrap gap-2">
                  <div>
                    <div className="text-[11px] mono text-[color:var(--muted)] uppercase tracking-wider">{new Date(e.occurred_at).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                    <div className="font-display text-lg font-semibold mt-1">{TYPE_LABEL[e.type]}</div>
                    <div className="text-sm text-[color:var(--ink-2)] mt-1">{e.summary}</div>
                    <div className="text-[11px] mono text-[color:var(--muted)] mt-2">{e.facility_name} · {e.clinician}</div>
                  </div>
                  <StatusPill status="routine">{e.fhir_resource_type}</StatusPill>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "fhir" && (
        <div className="frame p-6">
          <SectionTitle eyebrow="§ FHIR R4" title="Resource catalog (read-only)" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                  <th className="pb-3 pr-4">Resource</th>
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3 pr-4">Source Facility</th>
                  <th className="pb-3">ID</th>
                </tr>
              </thead>
              <tbody>
                {p.encounters?.map((e) => (
                  <tr key={e.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-3 pr-4 mono text-xs text-[color:var(--accent)]">{e.fhir_resource_type}</td>
                    <td className="py-3 pr-4 text-xs">{TYPE_LABEL[e.type]}</td>
                    <td className="py-3 pr-4 mono text-xs">{new Date(e.occurred_at).toISOString().slice(0, 10)}</td>
                    <td className="py-3 pr-4 text-xs">{e.facility_name}</td>
                    <td className="py-3 mono text-[10px] text-[color:var(--muted)] wrap-anywhere max-w-[220px]">{e.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "meta" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="frame p-6">
            <SectionTitle eyebrow="§ Demographics" title="Identity" />
            <div className="space-y-3 text-sm">
              <Row label="Full name" value={p.name} />
              <Row label="National ID" value={<span className="mono text-xs">{p.national_id}</span>} />
              <Row label="DOB" value={p.dob} />
              <Row label="Gender" value={p.gender} />
              <Row label="Province" value={p.province} />
              <Row label="Home facility" value={p.home_facility} />
            </div>
          </div>
          <div className="frame p-6">
            <SectionTitle eyebrow="§ Clinical" title="Conditions & allergies" />
            <div className="space-y-3 text-sm">
              <div>
                <div className="eyebrow mb-2">Conditions</div>
                <div className="flex flex-wrap gap-1">
                  {(p.conditions || []).map((c) => <span key={c} className="pill pill-neutral">{c}</span>)}
                  {(p.conditions || []).length === 0 && <span className="text-xs text-[color:var(--muted)]">None recorded</span>}
                </div>
              </div>
              <div>
                <div className="eyebrow mb-2">Allergies</div>
                <div className="flex flex-wrap gap-1">
                  {(p.allergies || []).map((a) => <span key={a} className="pill pill-urgent">{a}</span>)}
                  {(p.allergies || []).length === 0 && <span className="text-xs text-[color:var(--muted)]">None recorded</span>}
                </div>
              </div>
              <div className="ruler my-3" />
              <Row label="Data-share consent" value={<StatusPill status={p.consent_data_share ? "routine" : "critical"}>{p.consent_data_share ? "Granted" : "Revoked"}</StatusPill>} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const Row = ({ label, value }) => (
  <div className="flex items-center justify-between text-sm border-b pb-2" style={{ borderColor: "var(--line)" }}>
    <span className="eyebrow">{label}</span>
    <span>{value}</span>
  </div>
);
