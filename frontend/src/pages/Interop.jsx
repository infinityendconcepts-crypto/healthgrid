import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill } from "@/components/Primitives";

const SYSTEMS = [
  { id: "dhis2", name: "DHIS2", desc: "Aggregate health data reporting · National", type: "Reporting" },
  { id: "jac", name: "JAC Pharmacy", desc: "Hospital pharmacy management system", type: "Pharmacy" },
  { id: "clinicom", name: "Clinicom (Western Cape)", desc: "Provincial EHR — Western Cape", type: "EHR" },
  { id: "meditech", name: "Meditech (CHB)", desc: "Tertiary hospital EHR — Gauteng", type: "EHR" },
  { id: "nhls", name: "NHLS Laboratory LIS", desc: "Pathology results — National", type: "Lab" },
  { id: "discovery", name: "Discovery Health", desc: "Private medical aid claims feed", type: "Payer" },
  { id: "gems", name: "GEMS", desc: "Government Employees Medical Scheme", type: "Payer" },
  { id: "phcis", name: "PHCIS", desc: "Primary Health Care Information System", type: "EHR" },
];

export default function Interop() {
  const [log, setLog] = useState([]);
  const [endpoints, setEndpoints] = useState([]);
  useEffect(() => {
    api.get("/interop/log").then((r) => setLog(r.data)).catch(() => {});
    api.get("/marketplace").then((r) => setEndpoints(r.data.endpoints || [])).catch(() => {});
  }, []);

  const hourAgo = Date.now() - 60 * 60 * 1000;
  const exchangesLastHour = log.filter((row) => new Date(row.at).getTime() >= hourAgo).length;
  const successRate = log.length ? Math.round((log.filter((row) => row.status === "ok").length / log.length) * 100) : 0;

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Interoperability</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">The layer that connects them all.</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">FHIR R4 endpoints, consent-managed exchanges, immutable audit trail. No system replaced — only connected.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="frame p-4"><div className="eyebrow mb-1">Catalogued systems</div><div className="kpi-num">{SYSTEMS.length}</div><div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-1">integration catalog</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Published FHIR endpoints</div><div className="kpi-num">{endpoints.length}</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Exchanges · last hour</div><div className="kpi-num">{exchangesLastHour}</div><div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] mt-1">{log.length} in log</div></div>
        <div className="frame p-4"><div className="eyebrow mb-1">Successful exchanges</div><div className="kpi-num">{successRate}<span className="text-base">%</span></div></div>
      </div>

      <div>
        <SectionTitle eyebrow="§ Connected systems" title="System catalog" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SYSTEMS.map((s) => (
            <div key={s.id} className="frame p-5" data-testid={`system-${s.id}`}>
              <div className="flex justify-between items-start mb-2">
                <div className="font-display text-lg font-semibold">{s.name}</div>
                <span className="pill pill-routine">{s.type}</span>
              </div>
              <p className="text-xs text-[color:var(--muted)] leading-relaxed">{s.desc}</p>
              <div className="ruler my-3" />
              <div className="flex justify-between text-[10px] mono uppercase tracking-wider">
                <span className="text-[color:var(--accent)]">Catalogued integration</span>
                <span className="text-[color:var(--muted)]">FHIR R4</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="frame p-6">
        <SectionTitle eyebrow="§ Live exchange log" title="Recent data exchanges" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">Time</th>
                <th className="pb-3 pr-4">Source System</th>
                <th className="pb-3 pr-4">FHIR Resource</th>
                <th className="pb-3 pr-4">Direction</th>
                <th className="pb-3 pr-4">Records</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {log.map((row) => (
                <tr key={row.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-3 pr-4 mono text-xs text-[color:var(--muted)]">{new Date(row.at).toLocaleString('en-ZA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="py-3 pr-4">{row.source_system}</td>
                  <td className="py-3 pr-4 mono text-xs">{row.resource_type}</td>
                  <td className="py-3 pr-4 text-xs uppercase tracking-wider mono">{row.direction}</td>
                  <td className="py-3 pr-4 mono">{row.records}</td>
                  <td className="py-3"><StatusPill status={row.status}>{row.status}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
