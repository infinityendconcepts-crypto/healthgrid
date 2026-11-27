import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { ShieldCheck, FileLock2, AlertCircle, ClipboardList } from "lucide-react";

const EVENT_LABEL = {
  consent_granted: "Consent granted",
  consent_revoked: "Consent revoked",
  data_accessed: "Data accessed",
  referral_created: "Referral created",
  referral_status_changed: "Referral status changed",
  referral_rejected: "Referral rejected",
  patient_created: "Patient record created",
  patient_updated: "Patient record updated",
  notification_queued: "Notification queued",
  notification_retried: "Notification retried",
  export: "Data export",
  login: "User login",
  popia_request: "POPIA subject request",
};

const EVENT_STATUS = {
  consent_granted: "routine",
  consent_revoked: "urgent",
  data_accessed: "info",
  referral_created: "routine",
  export: "info",
  login: "neutral",
  popia_request: "urgent",
};

export default function Compliance() {
  const [log, setLog] = useState([]);
  const [patients, setPatients] = useState([]);
  const [incidents, setIncidents] = useState([]);
  useEffect(() => {
    api.get("/audit/log").then((r) => setLog(r.data)).catch(() => {});
    api.get("/patients").then((r) => setPatients(r.data)).catch(() => {});
    api.get("/incidents?status=open").then((r) => setIncidents(r.data)).catch(() => {});
  }, []);

  const consented = patients.filter((p) => p.consent_data_share).length;

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Governance, Risk & Compliance</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">POPIA · HPCSA · NHI compliance.</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Immutable audit trail, consent register, medico-legal flagging, equipment & pharmaceutical compliance hooks.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="frame p-4"><div className="eyebrow mb-1 flex items-center gap-2"><ShieldCheck size={12} /> POPIA controls</div><div className="kpi-num text-[color:var(--accent)]">Active</div><div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-1">audit + consent logging</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1 flex items-center gap-2"><FileLock2 size={12} /> Consented records</div><div className="kpi-num">{consented}</div><div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-1">of {patients.length} records</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1 flex items-center gap-2"><AlertCircle size={12} /> Open incidents</div><div className="kpi-num">{incidents.length}</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1 flex items-center gap-2"><ClipboardList size={12} /> Audit events</div><div className="kpi-num">{log.length}</div><div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-1">retained event log</div></div>
      </div>

      <div className="frame p-6">
        <SectionTitle eyebrow="§ POPIA audit trail" title="Immutable event log" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">Timestamp</th>
                <th className="pb-3 pr-4">Event</th>
                <th className="pb-3 pr-4">Actor</th>
                <th className="pb-3 pr-4">Description</th>
                <th className="pb-3">Severity</th>
              </tr>
            </thead>
            <tbody>
              {log.map((row) => (
                <tr key={row.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-3 pr-4 mono text-xs text-[color:var(--muted)]">{new Date(row.at).toLocaleString('en-ZA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="py-3 pr-4 font-medium">{EVENT_LABEL[row.event] || row.event}</td>
                  <td className="py-3 pr-4 text-sm">{row.actor}</td>
                  <td className="py-3 pr-4 text-xs text-[color:var(--ink-2)]">{row.description}</td>
                  <td className="py-3"><StatusPill status={EVENT_STATUS[row.event] || "info"}>{EVENT_STATUS[row.event] || "info"}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
