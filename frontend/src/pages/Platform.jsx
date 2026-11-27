import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { KpiCard, SectionTitle, StatusPill } from "@/components/Primitives";
import {
  Activity, BarChart3, BrainCircuit, Check, Cloud, Code2, Database, Download,
  FileLock2, GitBranch, Hospital, Languages, MessageSquare, Network, Radio,
  RefreshCcw, Send, ShieldCheck, Users,
} from "lucide-react";

const TABS = [
  { id: "fhir", label: "FHIR R4 API", icon: Network },
  { id: "records", label: "Unified Record", icon: Users },
  { id: "ai", label: "AI Operations", icon: BrainCircuit },
  { id: "field", label: "Field & Comms", icon: Cloud },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "governance", label: "Platform & GRC", icon: ShieldCheck },
];

const Panel = ({ eyebrow, title, action, children, className = "", testId }) => (
  <div className={`frame p-6 ${className}`} data-testid={testId}>
    {(eyebrow || title || action) && (
      <div className="flex items-start justify-between gap-4 flex-wrap mb-5">
        <SectionTitle eyebrow={eyebrow} title={title} />
        {action}
      </div>
    )}
    {children}
  </div>
);

const Field = ({ label, children }) => (
  <label className="block">
    <span className="eyebrow block mb-2">{label}</span>
    {children}
  </label>
);

const Json = ({ value }) => (
  <pre className="cell-border p-3 text-[11px] mono overflow-auto max-h-[320px] whitespace-pre-wrap" data-testid="json-view">
    {JSON.stringify(value, null, 2)}
  </pre>
);

const Row = ({ label, value }) => (
  <div className="flex items-center justify-between gap-4 border-b py-2" style={{ borderColor: "var(--line)" }}>
    <span className="eyebrow">{label}</span>
    <span className="text-sm text-right">{value}</span>
  </div>
);

const Bar = ({ value, max = 100, color = "var(--accent)" }) => (
  <div className="w-full h-1.5" style={{ background: "var(--bg-grid)" }}>
    <div style={{ width: `${Math.min(100, (value / max) * 100)}%`, height: "100%", background: color }} />
  </div>
);

const Sparkline = ({ values = [] }) => (
  <div className="flex items-end gap-1 h-9" data-testid="sparkline">
    {values.map((v, i) => (
      <div key={i} className="flex-1" style={{ height: `${Math.max(8, (v / Math.max(...values, 1)) * 100)}%`, background: "var(--accent-2)", opacity: 0.35 + (i / Math.max(values.length - 1, 1)) * 0.65 }} />
    ))}
  </div>
);

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const fmtTime = (v) => (v ? new Date(v).toLocaleString("en-ZA") : "—");

export default function Platform() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab = TABS.some((t) => t.id === requested) ? requested : "fhir";

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Extended platform</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight" data-testid="platform-title">Platform Modules</h1>
        <p className="text-sm text-[color:var(--muted)] mt-3 max-w-3xl">
          Operational capabilities from the Perability Health Platform plan: FHIR R4 interoperability, unified records,
          explainable AI, offline field work, patient communications, analytics and governance — running against the same local API.
        </p>
      </div>

      <div className="flex flex-wrap gap-1" data-testid="platform-tabs">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setParams({ tab: id })}
            className={`px-4 py-2 text-[11px] mono uppercase tracking-wider border flex items-center gap-2 ${
              tab === id ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"
            }`}
            data-testid={`platform-tab-${id}`}
          >
            <Icon size={13} strokeWidth={1.6} /> {label}
          </button>
        ))}
      </div>

      {tab === "fhir" && <FhirSection />}
      {tab === "records" && <RecordsSection />}
      {tab === "ai" && <AiOpsSection />}
      {tab === "field" && <CommsFieldSection />}
      {tab === "analytics" && <AnalyticsSection />}
      {tab === "governance" && <GovernanceSection />}
    </div>
  );
}

/* ------------------------------------------------------------------ FHIR */
function FhirSection() {
  const [meta, setMeta] = useState(null);
  const [types, setTypes] = useState([]);
  const [resourceType, setResourceType] = useState("Patient");
  const [patient, setPatient] = useState("");
  const [q, setQ] = useState("");
  const [bundle, setBundle] = useState(null);
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null);
  const [publishForm, setPublishForm] = useState({ patient_id: "pat-001", code: "Heart rate", value: "76", unit: "bpm" });

  useEffect(() => {
    api.get("/fhir/metadata").then((r) => setMeta(r.data));
    api.get("/fhir/resources").then((r) => setTypes(r.data));
  }, []);

  const search = useCallback(async () => {
    const params = new URLSearchParams({ _count: "20" });
    if (patient) params.set("patient", patient);
    if (q) params.set("q", q);
    const r = await api.get(`/fhir/${resourceType}?${params}`);
    setBundle(r.data);
  }, [resourceType, patient, q]);

  useEffect(() => { search(); }, [search]);

  const open = async (resource) => {
    setSelected(resource);
    const r = await api.get(`/fhir/${resource.resourceType}/${resource.id}/_history`);
    setHistory(r.data);
  };

  const publish = async () => {
    const value = Number(publishForm.value);
    if (!publishForm.patient_id.trim() || !publishForm.code.trim() || Number.isNaN(value)) return;
    const resource = {
      resourceType: "Observation", status: "final",
      code: { text: publishForm.code.trim() },
      valueQuantity: { value, unit: publishForm.unit.trim() },
      subject: { reference: `Patient/${publishForm.patient_id.trim()}` },
    };
    const r = await api.post("/fhir/transaction", {
      resourceType: "Bundle", type: "transaction", entry: [{ resource }],
    });
    const committed = r.data.entry?.[0]?.resource || resource;
    const version = r.data.entry?.[0]?.response?.versionId;
    toast.success(`FHIR transaction committed${version ? ` · v${version}` : ""}`);
    setSelected(committed);
    const h = await api.get(`/fhir/Observation/${committed.id}/_history`);
    setHistory(h.data);
    search();
    const types = await api.get("/fhir/resources");
    setTypes(types.data);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="FHIR version" value={meta?.fhirVersion || "—"} testId="fhir-version" />
        <KpiCard label="Resource types" value={types.length} testId="fhir-type-count" />
        <KpiCard label="Stored resources" value={types.reduce((a, b) => a + b.count, 0)} testId="fhir-resource-count" />
        <KpiCard label="SMART scopes" value={meta?.smart?.scopes?.length || 0} testId="fhir-scope-count" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ CapabilityStatement" title="Resource registry" className="col-span-12 lg:col-span-3" testId="fhir-types-panel">
          <div className="space-y-1">
            {types.map((t) => (
              <button key={t.type} onClick={() => setResourceType(t.type)}
                className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs mono ${resourceType === t.type ? "bg-[color:var(--accent-bg)] text-[color:var(--accent)]" : "hover:bg-[color:var(--bg-grid)]"}`}
                data-testid={`fhir-type-${t.type}`}>
                <span>{t.type}</span><span className="opacity-60">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="eyebrow mb-2">Interactions</div>
          <div className="flex flex-wrap gap-1">
            {["read", "search-type", "history-instance", "create"].map((i) => <span key={i} className="pill pill-neutral">{i}</span>)}
          </div>
        </Panel>

        <Panel eyebrow="§ search-type" title={`${resourceType} bundle`} className="col-span-12 lg:col-span-5" testId="fhir-search-panel"
          action={<button className="btn-ghost" onClick={publish} data-testid="fhir-publish-btn"><Code2 size={12} /> POST transaction</button>}>
          <div className="frame-ink p-3 mb-4 grid grid-cols-2 md:grid-cols-4 gap-2">
            <div>
              <div className="eyebrow text-[#9EA89B] mb-1">Patient ID</div>
              <input className="input-box py-1.5" value={publishForm.patient_id} onChange={(e) => setPublishForm({ ...publishForm, patient_id: e.target.value })} data-testid="fhir-publish-patient" />
            </div>
            <div>
              <div className="eyebrow text-[#9EA89B] mb-1">Observation</div>
              <input className="input-box py-1.5" value={publishForm.code} onChange={(e) => setPublishForm({ ...publishForm, code: e.target.value })} data-testid="fhir-publish-code" />
            </div>
            <div>
              <div className="eyebrow text-[#9EA89B] mb-1">Value</div>
              <input className="input-box py-1.5" value={publishForm.value} onChange={(e) => setPublishForm({ ...publishForm, value: e.target.value })} data-testid="fhir-publish-value" />
            </div>
            <div>
              <div className="eyebrow text-[#9EA89B] mb-1">Unit</div>
              <input className="input-box py-1.5" value={publishForm.unit} onChange={(e) => setPublishForm({ ...publishForm, unit: e.target.value })} data-testid="fhir-publish-unit" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Field label="Patient ID (optional)"><input className="input-box" value={patient} onChange={(e) => setPatient(e.target.value)} placeholder="pat-001" data-testid="fhir-patient-filter" /></Field>
            <Field label="Full-text query"><input className="input-box" value={q} onChange={(e) => setQ(e.target.value)} placeholder="hypertension" data-testid="fhir-query-filter" /></Field>
          </div>
          <div className="flex items-center justify-between text-[11px] mono text-[color:var(--muted)] mb-3">
            <span>{bundle?.total ?? 0} matches</span><span>FHIR searchset · page {bundle?.page || 1}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-2 pr-3">ID</th><th className="pb-2 pr-3">Updated</th><th className="pb-2">Subject</th>
              </tr></thead>
              <tbody>
                {(bundle?.entry || []).map((e, i) => (
                  <tr key={`${e.fullUrl}-${e.resource.meta?.versionId || i}`} onClick={() => open(e.resource)} className="border-t cursor-pointer hover:bg-[color:var(--bg-grid)]" style={{ borderColor: "var(--line)" }} data-testid="fhir-result-row">
                    <td className="py-2 pr-3 mono text-[color:var(--accent)]">{e.resource.id}</td>
                    <td className="py-2 pr-3 mono">{fmtDate(e.resource.meta?.lastUpdated)}</td>
                    <td className="py-2 mono wrap-anywhere max-w-[180px]">{e.resource.subject?.reference || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel eyebrow="§ read + _history" title="Selected resource" className="col-span-12 lg:col-span-4" testId="fhir-detail-panel">
          {!selected && <div className="text-sm text-[color:var(--muted)]">Select a resource from the search results to inspect its current version and full version history.</div>}
          {selected && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="mono text-xs">{selected.resourceType}/{selected.id}</span>
                <StatusPill status="ok">v{selected.meta?.versionId || 1}</StatusPill>
              </div>
              <Json value={selected} />
              {history && (
                <div>
                  <div className="eyebrow mb-2">Version history · {history.total} versions</div>
                  <div className="space-y-2">
                    {history.entry.map((h, i) => (
                      <div key={i} className="cell-border p-2 flex items-center justify-between text-[11px] mono">
                        <span>v{h.resource.meta?.versionId}</span>
                        <span className="text-[color:var(--muted)]">{fmtTime(h.resource.meta?.lastUpdated)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Records */
function RecordsSection() {
  const [patients, setPatients] = useState([]);
  const [pid, setPid] = useState("pat-001");
  const [consent, setConsent] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryMode, setSummaryMode] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [mpiStats, setMpiStats] = useState(null);
  const [conflicts, setConflicts] = useState([]);
  const [matchForm, setMatchForm] = useState({ name: "Thabo Mahlangu", dob: "1987-02-14", gender: "M", national_id: "1234567890123" });
  const [matchResult, setMatchResult] = useState(null);
  const [justification, setJustification] = useState("EMERGENCY-01");
  const [breakResult, setBreakResult] = useState(null);

  useEffect(() => {
    api.get("/patients").then((r) => setPatients(r.data));
    api.get("/mpi/stats").then((r) => setMpiStats(r.data));
    loadCandidates();
    loadConflicts();
  }, []);

  const loadCandidates = () => api.get("/mpi/candidates").then((r) => setCandidates(r.data));
  const loadConflicts = () => api.get("/sync/delta").then((r) => setConflicts(r.data.conflicts || []));

  const loadClinical = useCallback(async (cursor) => {
    const suffix = `${summaryMode ? "&summary=true" : ""}`;
    const tl = await api.get(`/patients/${pid}/timeline?limit=8${suffix}${cursor ? `&cursor=${cursor}` : ""}`);
    if (cursor) setTimeline((prev) => ({ ...tl.data, events: [...(prev?.events || []), ...tl.data.events] }));
    else setTimeline(tl.data);
  }, [pid, summaryMode]);

  useEffect(() => {
    api.get(`/consent/${pid}`).then((r) => setConsent(r.data));
    api.get(`/patients/${pid}/clinical-summary`).then((r) => setSummary(r.data));
    loadClinical();
  }, [pid, loadClinical]);

  const toggleConsent = async (row) => {
    await api.post("/consent", {
      patient_id: pid, purpose: row.purpose, organization: row.organization,
      data_category: row.data_category, granted: !row.granted,
    });
    toast.success(`${row.purpose} consent ${row.granted ? "revoked" : "granted"}`);
    const r = await api.get(`/consent/${pid}`);
    setConsent(r.data);
  };

  const breakGlass = async () => {
    const r = await api.post("/consent/break-glass", { patient_id: pid, justification_code: justification });
    setBreakResult(r.data.record);
    toast.success("Emergency access recorded in elevated audit log");
  };

  const decideCandidate = async (id, action) => {
    await api.post(`/mpi/${id}/${action}`);
    toast.success(`Candidate ${action === "merge" ? "merged" : "rejected"}`);
    loadCandidates();
    api.get("/mpi/stats").then((r) => setMpiStats(r.data));
  };

  const runMatch = async () => {
    const r = await api.post("/mpi/match", matchForm);
    setMatchResult(r.data);
  };

  const resolve = async (conflict, source) => {
    await api.post(`/sync/conflicts/${conflict.id}/resolve`, { value: source === "server" ? conflict.server_value : conflict.local_value });
    toast.success("Conflict resolved");
    loadConflicts();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="MPI pending matches" value={mpiStats?.pending ?? "—"} testId="mpi-pending-kpi" />
        <KpiCard label="Identifier coverage" value={`${mpiStats?.exact_match_rate || 0}%`} sub={`${mpiStats?.nhi_linked || 0} records linked`} testId="mpi-rate-kpi" />
        <KpiCard label="Sync conflicts" value={conflicts.length} testId="sync-conflict-kpi" />
        <KpiCard label="Timeline events" value={timeline?.total ?? 0} testId="timeline-kpi" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Unified patient record" title="Longitudinal timeline" className="col-span-12 lg:col-span-5" testId="timeline-panel"
          action={
            <div className="flex items-center gap-2">
              <select className="input-box w-auto text-xs" value={pid} onChange={(e) => setPid(e.target.value)} data-testid="timeline-patient-select">
                {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button className="btn-ghost" onClick={() => setSummaryMode(!summaryMode)} data-testid="summary-mode-btn">{summaryMode ? "Full view" : "Summary"}</button>
            </div>
          }>
          <div className="tl-rail space-y-4">
            {(timeline?.events || []).map((e, i) => (
              <div key={`${e.id}-${i}`} className="tl-node done">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] mono text-[color:var(--muted)] uppercase tracking-wider">{fmtTime(e.at)} · {e.type}</div>
                    <div className="text-sm font-medium mt-1">{e.title}</div>
                    {e.detail && <div className="text-xs text-[color:var(--muted)] mt-1">{e.detail}</div>}
                  </div>
                  {e.status && <StatusPill status={e.status}>{e.status.replace("_", " ")}</StatusPill>}
                </div>
              </div>
            ))}
          </div>
          {timeline?.next_cursor && <button className="btn-ghost mt-4" onClick={() => loadClinical(timeline.next_cursor)} data-testid="timeline-more-btn">Load more</button>}
          {summary && (
            <div className="ruler mt-5 pt-4">
              <div className="eyebrow mb-2">Clinical summary · {summary.name}</div>
              <div className="text-xs space-y-1">
                <div>Conditions: {summary.conditions?.join(", ") || "None"}</div>
                <div>Allergies: {summary.allergies?.join(", ") || "None"}</div>
                <div>Medications: {summary.medications?.filter(Boolean).join(", ") || "None"}</div>
              </div>
            </div>
          )}
        </Panel>

        <Panel eyebrow="§ Granular consent" title="Purpose-based access" className="col-span-12 lg:col-span-4" testId="consent-panel">
          <div className="space-y-2">
            {(consent?.records || []).map((r) => (
              <div key={r.id} className="cell-border p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium capitalize">{r.purpose} · <span className="text-[color:var(--muted)]">{r.data_category}</span></div>
                  <div className="text-[10px] mono text-[color:var(--muted)] mt-1">until {fmtDate(r.expires_at)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={r.valid ? "ok" : "critical"}>{r.valid ? "Valid" : r.granted ? "Expired" : "Revoked"}</StatusPill>
                  <button className="btn-ghost px-2 py-1 text-[9px]" onClick={() => toggleConsent(r)} data-testid={`consent-toggle-${r.purpose}`}>
                    {r.granted ? "Revoke" : "Grant"}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="eyebrow mb-3">Break-glass emergency access</div>
          <div className="flex gap-2">
            <input className="input-box" value={justification} onChange={(e) => setJustification(e.target.value)} data-testid="break-glass-code" />
            <button className="btn-outline shrink-0" onClick={breakGlass} data-testid="break-glass-btn"><FileLock2 size={12} /> Log</button>
          </div>
          {breakResult && <div className="mt-3 text-[10px] mono text-[color:var(--muted)]">Elevated audit record: {breakResult.id}</div>}
        </Panel>

        <Panel eyebrow="§ Master patient index" title="Identity resolution" className="col-span-12 lg:col-span-3" testId="mpi-panel">
          <div className="space-y-3">
            <Field label="Candidate name"><input className="input-box" value={matchForm.name} onChange={(e) => setMatchForm({ ...matchForm, name: e.target.value })} data-testid="mpi-name" /></Field>
            <Field label="Date of birth"><input className="input-box" value={matchForm.dob} onChange={(e) => setMatchForm({ ...matchForm, dob: e.target.value })} data-testid="mpi-dob" /></Field>
            <Field label="National ID"><input className="input-box" value={matchForm.national_id} onChange={(e) => setMatchForm({ ...matchForm, national_id: e.target.value })} data-testid="mpi-id" /></Field>
            <button className="btn-ink w-full justify-center" onClick={runMatch} data-testid="mpi-match-btn"><ShieldCheck size={12} /> Run Jaro-Winkler match</button>
            {matchResult && (
              <div className="cell-border p-3 space-y-1 text-xs" data-testid="mpi-match-result">
                <Row label="NHI valid" value={<StatusPill status={matchResult.luhn_valid ? "ok" : "critical"}>{matchResult.luhn_valid ? "Yes" : "No"}</StatusPill>} />
                <Row label="Best match" value={matchResult.best_match?.name || "—"} />
                <Row label="Score" value={`${matchResult.best_match?.score || 0}%`} />
                <Row label="Action" value={<StatusPill status={matchResult.action === "auto_match" ? "ok" : "warn"}>{matchResult.action}</StatusPill>} />
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel eyebrow="§ Merge audit" title="Potential duplicate patients" testId="mpi-candidates-panel"
        action={<span className="text-[11px] mono text-[color:var(--muted)]">review threshold 88%</span>}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
              <th className="pb-3 pr-4">Candidate</th><th className="pb-3 pr-4">DOB</th><th className="pb-3 pr-4">Match score</th><th className="pb-3">Decision</th>
            </tr></thead>
            <tbody>
              {candidates.map((c) => (
                <tr key={c.id} className="border-t" style={{ borderColor: "var(--line)" }} data-testid="mpi-candidate-row">
                  <td className="py-3 pr-4">{c.name}<div className="mono text-[10px] text-[color:var(--muted)]">{c.national_id}</div></td>
                  <td className="py-3 pr-4 mono">{c.dob}</td>
                  <td className="py-3 pr-4"><div className="w-24"><Bar value={c.score} /></div><span className="mono">{c.score}%</span></td>
                  <td className="py-3 flex gap-2">
                    <button className="btn-ghost px-2 py-1 text-[9px]" onClick={() => decideCandidate(c.id, "merge")} data-testid={`mpi-merge-${c.id}`}>Merge</button>
                    <button className="btn-ghost px-2 py-1 text-[9px]" onClick={() => decideCandidate(c.id, "reject")} data-testid={`mpi-reject-${c.id}`}>Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel eyebrow="§ Offline-first sync" title="Conflict resolution queue" testId="sync-conflicts-panel">
        <div className="space-y-2">
          {conflicts.map((c) => (
            <div key={c.id} className="cell-border p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium capitalize">{c.field} · {c.patient_id}</div>
                <div className="text-[10px] mono text-[color:var(--muted)] mt-1">{c.kind === "clinical" ? "clinical — server wins" : "non-clinical — last write wins"}</div>
              </div>
              <div className="text-xs mono">
                <span className="text-[color:var(--critical)]">local: {c.local_value}</span>
                <span className="mx-2 text-[color:var(--muted)]">/</span>
                <span className="text-[color:var(--accent)]">server: {c.server_value}</span>
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost px-2 py-1 text-[9px]" onClick={() => resolve(c, "server")} data-testid={`resolve-server-${c.id}`}>Keep server</button>
                <button className="btn-ghost px-2 py-1 text-[9px]" onClick={() => resolve(c, "local")} data-testid={`resolve-local-${c.id}`}>Keep local</button>
              </div>
            </div>
          ))}
          {conflicts.length === 0 && <div className="text-sm text-[color:var(--muted)]">No pending conflicts. All offline records are reconciled.</div>}
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------- AI */
function AiOpsSection() {
  const [modules, setModules] = useState([]);
  const [models, setModels] = useState([]);
  const [capacity, setCapacity] = useState(null);
  const [patients, setPatients] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [routeForm, setRouteForm] = useState({ patient_id: "pat-001", from_facility_id: "fac-soweto-clinic", specialty: "cardiology", urgency: "urgent", reason: "Chest pain" });
  const [routeResult, setRouteResult] = useState(null);
  const [createdRef, setCreatedRef] = useState("");

  useEffect(() => {
    api.get("/ai/modules").then((r) => setModules(r.data));
    api.get("/ai/models").then((r) => setModels(r.data));
    api.get("/patients").then((r) => setPatients(r.data));
    api.get("/facilities").then((r) => setFacilities(r.data));
    refreshCapacity();
  }, []);

  const refreshCapacity = () => api.get("/capacity/live").then((r) => setCapacity(r.data));

  const runRoute = async () => {
    setCreatedRef("");
    const r = await api.post("/referrals/route", routeForm);
    setRouteResult(r.data);
    toast.success(`Ranked ${r.data.recommendations.length} receiving facilities`);
  };

  const createFromRoute = async (toFacilityId) => {
    const r = await api.post("/referrals", {
      patient_id: routeForm.patient_id,
      reason: routeForm.reason || `${routeForm.specialty} referral`,
      urgency: routeForm.urgency,
      from_facility_id: routeForm.from_facility_id,
      to_facility_id: toFacilityId,
      services: [],
    });
    setCreatedRef(r.data.id);
    toast.success(`Referral ${r.data.id} created`);
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow mb-2">§ Explainable operational intelligence</div>
        <h2 className="font-display text-2xl font-semibold">Six production AI modules</h2>
        <p className="text-sm text-[color:var(--muted)] mt-2">Every prediction exposes its drivers, model version and fallback level for clinical and operational review.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {modules.map((m) => (
          <Panel key={m.id} eyebrow={`${m.id} · ${m.short}`} title={m.name} className="flex flex-col" testId={`ai-module-${m.id}`}
            action={<StatusPill status={m.severity}>{m.severity}</StatusPill>}>
            <p className="text-sm text-[color:var(--ink-2)] leading-relaxed">{m.description}</p>
            <div className="frame-ink p-4 mt-4">
              <div className="eyebrow text-[#9EA89B] mb-2">Latest model output</div>
              <div className="text-sm text-[#F5F4EE]">{m.prediction}</div>
            </div>
            <div className="mt-4"><Sparkline values={m.history} /></div>
            <div className="ruler my-4" />
            <div className="space-y-1 text-[11px]">
              <Row label="Key drivers" value={m.drivers.join(" · ")} />
              <Row label="Model" value={<span className="mono">{m.model_version}</span>} />
              <Row label="Accuracy" value={`${m.metric_label} ${m.metric}`} />
              <Row label="Coverage" value={m.coverage} />
              <Row label="Fallback" value={m.fallback_level} />
            </div>
          </Panel>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Live capacity dashboard" title="Facility occupancy & queues" className="col-span-12 lg:col-span-7" testId="capacity-panel"
          action={<button className="btn-ghost" onClick={refreshCapacity} data-testid="capacity-refresh"><RefreshCcw size={12} /> Refresh</button>}>
          <div className="text-[10px] mono text-[color:var(--muted)] mb-3 flex items-center gap-2">
            <Radio size={11} /> WS /api/ws/capacity · polling fallback · updated {fmtTime(capacity?.updated_at)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">Facility</th><th className="pb-3 pr-4">Occupancy</th><th className="pb-3 pr-4">Beds open</th><th className="pb-3">Queue</th>
              </tr></thead>
              <tbody>
                {(capacity?.facilities || []).map((f) => (
                  <tr key={f.id} className="border-t" style={{ borderColor: "var(--line)" }} data-testid="capacity-row">
                    <td className="py-2 pr-4"><div>{f.name}</div><div className="mono text-[10px] text-[color:var(--muted)]">{f.province}</div></td>
                    <td className="py-2 pr-4 w-40"><div className="flex justify-between"><span className="mono">{f.occupancy_pct}%</span><span className="mono text-[color:var(--muted)]">{f.occupied_beds}/{f.capacity_beds}</span></div><Bar value={f.occupancy_pct} color={f.occupancy_pct > 90 ? "var(--critical)" : f.occupancy_pct > 75 ? "var(--urgent)" : "var(--accent)"} /></td>
                    <td className="py-2 pr-4 mono">{f.open_slots}</td>
                    <td className="py-2 mono">{f.waiting} · ~{f.avg_wait_min} min est.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel eyebrow="§ AI referral routing" title="Recommend receiving facility" className="col-span-12 lg:col-span-5" testId="routing-panel">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Patient"><select className="input-box" value={routeForm.patient_id} onChange={(e) => setRouteForm({ ...routeForm, patient_id: e.target.value })} data-testid="route-patient">
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></Field>
            <Field label="From facility"><select className="input-box" value={routeForm.from_facility_id} onChange={(e) => setRouteForm({ ...routeForm, from_facility_id: e.target.value })} data-testid="route-from">
              {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></Field>
            <Field label="Specialty"><select className="input-box" value={routeForm.specialty} onChange={(e) => setRouteForm({ ...routeForm, specialty: e.target.value })} data-testid="route-specialty">
              {["cardiology", "trauma", "oncology", "neurology", "maternal", "general"].map((s) => <option key={s}>{s}</option>)}
            </select></Field>
            <Field label="Urgency"><select className="input-box" value={routeForm.urgency} onChange={(e) => setRouteForm({ ...routeForm, urgency: e.target.value })} data-testid="route-urgency">
              {["routine", "urgent", "critical"].map((s) => <option key={s}>{s}</option>)}
            </select></Field>
          </div>
          <Field label="Reason"><input className="input-box mt-3" value={routeForm.reason} onChange={(e) => setRouteForm({ ...routeForm, reason: e.target.value })} data-testid="route-reason" /></Field>
          <button className="btn-ink mt-4 w-full justify-center" onClick={runRoute} data-testid="route-run"><GitBranch size={12} /> Rank facilities</button>

          {routeResult && (
            <div className="mt-5 space-y-2" data-testid="route-results">
              {routeResult.recommendations.map((r, i) => (
                <div key={r.facility_id} className="cell-border p-3">
                  <div className="flex justify-between text-xs font-medium">
                    <span>{i + 1}. {r.name}</span><StatusPill status={i === 0 ? "ok" : "info"}>{r.score}</StatusPill>
                  </div>
                  <div className="text-[11px] text-[color:var(--muted)] mt-2">{r.rationale}</div>
                  <div className="text-[10px] mono mt-2">{r.distance_km} km · {r.available_beds} beds · {r.acceptance_rate}% acceptance · {r.wait_days ?? 2} day wait</div>
                  {i === 0 && (
                    <button className="btn-ghost mt-3" onClick={() => createFromRoute(r.facility_id)} disabled={Boolean(createdRef)} data-testid="route-create-referral">
                      <Send size={11} /> {createdRef ? `Created ${createdRef}` : "Create referral"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel eyebrow="§ Model registry" title="Versioned models & audit trail" testId="model-registry-panel">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
              <th className="pb-3 pr-4">Model</th><th className="pb-3 pr-4">Module</th><th className="pb-3 pr-4">Trained</th><th className="pb-3 pr-4">Points</th><th className="pb-3">Status</th>
            </tr></thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-4 mono">{m.version}</td><td className="py-2 pr-4">{m.module}</td>
                  <td className="py-2 pr-4 mono">{m.trained_at}</td><td className="py-2 pr-4 mono">{m.data_points.toLocaleString()}</td>
                  <td className="py-2"><StatusPill status="ok">{m.status}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* --------------------------------------------------------- Field/comms */
function CommsFieldSection() {
  const [templatesData, setTemplatesData] = useState(null);
  const [comms, setComms] = useState({ referral_id: "ref-1000", template: "referral_created", channel: "whatsapp", language: "zu", phone: "+27831234567" });
  const [sent, setSent] = useState(null);
  const [optOut, setOptOut] = useState({ phone: "+27831234567", channel: "sms", opted_out: true });
  const [facilities, setFacilities] = useState([]);
  const [queueFacility, setQueueFacility] = useState("fac-chb");
  const [queue, setQueue] = useState(null);
  const [home, setHome] = useState(null);
  const [sync, setSync] = useState(null);
  const [patients, setPatients] = useState([]);
  const [encounter, setEncounter] = useState({ patient_id: "pat-001", facility_id: "", complaint_code: "J22", hr: "82", temp: "37.1", notes: "Field encounter" });

  const loadQueue = (fid) => api.get(`/queue/${fid}`).then((r) => setQueue(r.data));

  useEffect(() => {
    api.get("/communications/templates").then((r) => setTemplatesData(r.data));
    api.get("/facilities").then((r) => {
      setFacilities(r.data);
      setEncounter((e) => ({ ...e, facility_id: e.facility_id || r.data[0]?.id || "" }));
    });
    api.get("/field/home").then((r) => setHome(r.data));
    api.get("/field/patients").then((r) => setPatients(r.data));
    api.get("/sync/status").then((r) => setSync(r.data));
  }, []);

  useEffect(() => { loadQueue(queueFacility); }, [queueFacility]);

  const send = async () => {
    const r = await api.post("/communications/send", comms);
    setSent(r.data.notification);
    toast.success(`${r.data.notification.channel} message ${r.data.notification.status}`);
  };

  const saveOptOut = async () => {
    const r = await api.post("/communications/opt-out", optOut);
    toast.success(`Opt-out ${r.data.opted_out ? "recorded" : "removed"} for ${r.data.phone}`);
  };

  const captureOffline = async () => {
    await api.post("/field/encounters", {
      patient_id: encounter.patient_id, facility_id: encounter.facility_id || null,
      complaint_code: encounter.complaint_code,
      vitals: { hr: Number(encounter.hr), temp: Number(encounter.temp) }, notes: encounter.notes,
    });
    toast.success("Encounter queued for sync");
    api.get("/field/home").then((h) => setHome(h.data));
    api.get("/sync/status").then((s) => setSync(s.data));
  };

  const syncNow = async () => {
    const r = await api.post("/field/sync");
    toast.success(`${r.data.promoted} encounter${r.data.promoted === 1 ? "" : "s"} promoted to the longitudinal record`);
    setSync({ ...(sync || {}), last_sync: r.data.server_time, pending_records: 0, drafts: 0 });
    api.get("/field/home").then((h) => setHome(h.data));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Today's field queue" value={home?.today_queue ?? "—"} testId="field-queue-kpi" />
        <KpiCard label="Pending referrals" value={home?.pending_referrals ?? "—"} testId="field-pending-kpi" />
        <KpiCard label="Offline records" value={home?.offline_records ?? 0} testId="field-offline-kpi" />
        <KpiCard label="Sync state" value={home?.sync_status || "—"} testId="field-sync-kpi" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Multilingual notifications" title="Compose patient message" className="col-span-12 lg:col-span-6" testId="comms-panel">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Referral ID"><input className="input-box" value={comms.referral_id} onChange={(e) => setComms({ ...comms, referral_id: e.target.value })} data-testid="comms-referral" /></Field>
            <Field label="Template"><select className="input-box" value={comms.template} onChange={(e) => setComms({ ...comms, template: e.target.value })} data-testid="comms-template">
              {(templatesData?.templates || []).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select></Field>
            <Field label="Channel"><select className="input-box" value={comms.channel} onChange={(e) => setComms({ ...comms, channel: e.target.value })} data-testid="comms-channel">
              {["whatsapp", "sms"].map((c) => <option key={c}>{c}</option>)}
            </select></Field>
            <Field label="Language"><select className="input-box" value={comms.language} onChange={(e) => setComms({ ...comms, language: e.target.value })} data-testid="comms-language">
              {(templatesData?.languages || []).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select></Field>
          </div>
          <Field label="MSISDN"><input className="input-box mt-3" value={comms.phone} onChange={(e) => setComms({ ...comms, phone: e.target.value })} data-testid="comms-phone" /></Field>
          <button className="btn-ink mt-4" onClick={send} data-testid="comms-send"><Send size={12} /> Send {comms.channel}</button>

          <div className="ruler my-5" />
          <div className="eyebrow mb-3">Six supported languages</div>
          <div className="flex flex-wrap gap-1">
            {(templatesData?.languages || []).map((l) => <span key={l.code} className="pill pill-info"><Languages size={10} className="mr-1" />{l.label}</span>)}
          </div>
          {sent && (
            <div className="frame-ink p-4 mt-4" data-testid="comms-result">
              <div className="eyebrow text-[#9EA89B] mb-2">{sent.channel} · {sent.language} · {sent.status}</div>
              <div className="text-sm text-[#F5F4EE]">{sent.message}</div>
            </div>
          )}

          <div className="ruler my-5" />
          <div className="eyebrow mb-3">Opt-out register</div>
          <div className="flex gap-2">
            <input className="input-box" value={optOut.phone} onChange={(e) => setOptOut({ ...optOut, phone: e.target.value })} data-testid="optout-phone" />
            <button className="btn-outline shrink-0" onClick={saveOptOut} data-testid="optout-save">Save</button>
          </div>
        </Panel>

        <Panel eyebrow="§ Virtual queue" title={`Live queue · ${queue?.facility_name || ""}`} className="col-span-12 lg:col-span-3" testId="queue-panel">
          <select className="input-box mb-4" value={queueFacility} onChange={(e) => { setQueueFacility(e.target.value); loadQueue(e.target.value); }} data-testid="queue-facility">
            {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <div className="space-y-2">
            {(queue?.queue || []).map((q) => (
              <div key={q.patient_id} className="cell-border p-3 flex items-center justify-between text-xs">
                <div><div className="font-medium">{q.patient_name}</div><div className="mono text-[10px] text-[color:var(--muted)] mt-1">position {q.position}</div></div>
                <div className="text-right"><div className="mono">{q.estimated_wait_min} min</div><StatusPill status={q.status === "waiting" ? "warn" : "routine"}>{q.status}</StatusPill></div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="§ Mobile offline-first" title="Field encounter capture" className="col-span-12 lg:col-span-3" testId="field-panel">
          <div className="space-y-3">
            <Field label="Patient"><select className="input-box" value={encounter.patient_id} onChange={(e) => setEncounter({ ...encounter, patient_id: e.target.value })} data-testid="field-patient">
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></Field>
            <Field label="Facility"><select className="input-box" value={encounter.facility_id} onChange={(e) => setEncounter({ ...encounter, facility_id: e.target.value })} data-testid="field-facility">
              {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></Field>
            <Field label="Complaint code (ICD-10)"><input className="input-box" value={encounter.complaint_code} onChange={(e) => setEncounter({ ...encounter, complaint_code: e.target.value })} data-testid="field-code" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="HR"><input className="input-box" value={encounter.hr} onChange={(e) => setEncounter({ ...encounter, hr: e.target.value })} data-testid="field-hr" /></Field>
              <Field label="Temp"><input className="input-box" value={encounter.temp} onChange={(e) => setEncounter({ ...encounter, temp: e.target.value })} data-testid="field-temp" /></Field>
            </div>
            <Field label="Notes"><textarea className="input-box" rows={3} value={encounter.notes} onChange={(e) => setEncounter({ ...encounter, notes: e.target.value })} data-testid="field-notes" /></Field>
            <button className="btn-ink w-full justify-center" onClick={captureOffline} data-testid="field-save-sync"><Cloud size={12} /> Queue encounter</button>
            <button className="btn-outline w-full justify-center" onClick={syncNow} data-testid="field-sync-now">Sync queued encounters</button>
          </div>
          <div className="ruler my-5" />
          <div className="text-[11px] mono text-[color:var(--muted)] space-y-1">
            <div>queued on server: {home?.offline_records ?? 0}</div>
            <div>last sync: {fmtTime(sync?.last_sync)}</div>
            <div>conflicts: {sync?.conflicts ?? 0}</div>
            <div>clinical rules: server-wins · non-clinical: last-write-wins</div>
          </div>
        </Panel>
      </div>

      <Panel eyebrow="§ Delivery templates" title="Approved message catalogue" testId="comms-templates-panel">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {(templatesData?.templates || []).map((t) => (
            <div key={t.id} className="cell-border p-4">
              <div className="flex justify-between items-center"><span className="text-sm font-medium">{t.title}</span><StatusPill status={t.channel === "whatsapp" ? "ok" : "info"}>{t.channel}</StatusPill></div>
              <div className="text-xs text-[color:var(--muted)] mt-2">{t.description}</div>
              <div className="text-[10px] mono mt-3 wrap-anywhere">{t.translations?.zu}</div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------ Analytics */
function AnalyticsSection() {
  const [overview, setOverview] = useState(null);
  const [referrals, setReferrals] = useState(null);
  const [population, setPopulation] = useState(null);
  const [usage, setUsage] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [report, setReport] = useState({ name: "Daily operations", frequency: "daily", view: "overview", recipients: "doh@healthgrid.za" });

  useEffect(() => {
    api.get("/analytics/overview").then((r) => setOverview(r.data));
    api.get("/analytics/referrals").then((r) => setReferrals(r.data));
    api.get("/analytics/population").then((r) => setPopulation(r.data));
    api.get("/analytics/api-usage").then((r) => setUsage(r.data));
    api.get("/reports/schedule").then((r) => setSchedules(r.data));
  }, []);

  const download = async (view) => {
    const r = await api.get(`/analytics/export?view=${view}&format=csv`, { responseType: "blob" });
    const url = URL.createObjectURL(r.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = `healthgrid-${view}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${view} report downloaded`);
  };

  const schedule = async () => {
    const r = await api.post("/reports/schedule", report);
    setSchedules((s) => [...s, r.data.schedule]);
    toast.success("Scheduled report created");
  };

  const volumeMax = Math.max(1, ...(overview?.patient_volume || []).map((v) => v.value));
  const populationMax = Math.max(1, ...(population?.disease_burden || []).map((p) => p.rate));
  const usageMax = Math.max(1, ...(usage?.daily || []).map((d) => d.calls));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Avg referral wait" value={`${overview?.avg_wait_min ?? "—"} min`} testId="analytics-wait-kpi" />
        <KpiCard label="Referrals on file" value={overview?.referral_funnel?.created ?? "—"} testId="analytics-referral-kpi" />
        <KpiCard label="Data completeness" value={`${overview?.completeness_score ?? 0}%`} testId="analytics-completeness-kpi" />
        <KpiCard label="API error rate" value={`${usage?.error_rate ?? 0}%`} testId="analytics-error-kpi" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Volume & utilisation" title="National operations" className="col-span-12 lg:col-span-7" testId="analytics-volume-panel"
          action={<button className="btn-ghost" onClick={() => download("overview")} data-testid="analytics-export"><Download size={12} /> Export CSV</button>}>
          <div className="eyebrow mb-3">Patient volume · 6 months</div>
          <div className="flex items-end gap-3 h-32">
            {(overview?.patient_volume || []).map((v) => (
              <div key={v.label} className="flex-1 flex flex-col items-center gap-2">
                <div className="text-[10px] mono">{v.value}</div>
                <div className="w-full" style={{ height: `${Math.max(3, (v.value / volumeMax) * 90)}px`, background: "var(--accent)", opacity: 0.75 }} />
                <div className="text-[10px] mono text-[color:var(--muted)]">{v.label}</div>
              </div>
            ))}
          </div>
          <div className="ruler my-6" />
          <div className="eyebrow mb-3">Resource utilisation</div>
          <div className="space-y-3">
            {(overview?.utilization || []).map((u) => (
              <div key={u.label}>
                <div className="flex justify-between text-xs mb-1"><span>{u.label}</span><span className="mono">{u.value}%</span></div>
                <Bar value={u.value} color={u.value > 85 ? "var(--critical)" : "var(--accent)"} />
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="§ Referral funnel" title="Flow performance" className="col-span-12 lg:col-span-5" testId="analytics-funnel-panel">
          <div className="space-y-3">
            {Object.entries(overview?.referral_funnel || {}).map(([k, v], i, arr) => (
              <div key={k}>
                <div className="flex justify-between text-xs mb-1"><span className="capitalize">{k}</span><span className="mono">{v}</span></div>
                <Bar value={v} max={arr[0][1]} />
              </div>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="eyebrow mb-3">Acceptance by pathway</div>
          <div className="space-y-2">
            {(referrals?.acceptance_by_specialty || []).map((s) => (
              <div key={s.specialty} className="flex justify-between text-xs"><span>{s.specialty}</span><span className="mono">{s.rate}%</span></div>
            ))}
          </div>
          <div className="flex gap-2 mt-4">
            <button className="btn-ghost" onClick={() => download("referrals")} data-testid="analytics-export-referrals">Referrals CSV</button>
            <button className="btn-ghost" onClick={() => download("population")} data-testid="analytics-export-population">Population CSV</button>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Population health" title="Patient records by province" className="col-span-12 lg:col-span-6" testId="analytics-population-panel">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
            {(population?.disease_burden || []).map((p) => (
              <div key={p.province}>
                <div className="flex justify-between text-xs mb-1"><span>{p.province}</span><span className="mono">{p.rate} records</span></div>
                <Bar value={p.rate} max={populationMax} />
              </div>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div><div className="eyebrow mb-1">Records with conditions</div><div className="kpi-num">{population?.condition_recorded_rate || 0}%</div></div>
            <div><div className="eyebrow mb-1">Consent granted</div><div className="kpi-num">{population?.consent_rate || 0}%</div></div>
          </div>
        </Panel>

        <Panel eyebrow="§ API marketplace usage" title="Platform consumption" className="col-span-12 lg:col-span-6" testId="analytics-usage-panel">
          <div className="flex items-end gap-2 h-28">
            {(usage?.daily || []).map((d) => (
              <div key={d.day} className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full" style={{ height: `${Math.max(3, (d.calls / usageMax) * 90)}px`, background: "var(--accent-2)" }} />
                <div className="text-[10px] mono text-[color:var(--muted)]">{d.day}</div>
              </div>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="space-y-2">
            {(usage?.endpoints || []).map((e) => (
              <div key={e.name} className="flex justify-between text-xs"><span>{e.name}</span><span className="mono">{e.calls.toLocaleString()}</span></div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel eyebrow="§ Scheduled reporting" title="PDF / Excel delivery" testId="reports-panel">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <Field label="Report name"><input className="input-box" value={report.name} onChange={(e) => setReport({ ...report, name: e.target.value })} data-testid="report-name" /></Field>
          <Field label="Frequency"><select className="input-box" value={report.frequency} onChange={(e) => setReport({ ...report, frequency: e.target.value })} data-testid="report-frequency">
            {["daily", "weekly", "monthly"].map((f) => <option key={f}>{f}</option>)}
          </select></Field>
          <Field label="View"><select className="input-box" value={report.view} onChange={(e) => setReport({ ...report, view: e.target.value })} data-testid="report-view">
            {["overview", "referrals", "population"].map((v) => <option key={v}>{v}</option>)}
          </select></Field>
          <Field label="Recipients"><input className="input-box" value={report.recipients} onChange={(e) => setReport({ ...report, recipients: e.target.value })} data-testid="report-recipients" /></Field>
          <button className="btn-ink h-[42px] justify-center" onClick={schedule} data-testid="report-schedule">Schedule</button>
        </div>
        <div className="ruler my-5" />
        <div className="space-y-2">
          {schedules.map((s) => (
            <div key={s.id} className="cell-border p-3 flex items-center justify-between text-xs">
              <div><span className="font-medium">{s.name}</span><span className="mono text-[color:var(--muted)] ml-3">{s.frequency} · {s.view} · {s.recipients}</span></div>
              <StatusPill status="ok">active</StatusPill>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------- Governance */
function GovernanceSection() {
  const [tiers, setTiers] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [terms, setTerms] = useState([]);
  const [termFilter, setTermFilter] = useState({ system: "", q: "" });
  const [activities, setActivities] = useState([]);
  const [dsars, setDsars] = useState([]);
  const [breaches, setBreaches] = useState([]);
  const [dsar, setDsar] = useState({ patient_id: "pat-001", type: "access" });

  useEffect(() => {
    api.get("/billing/tiers").then((r) => setTiers(r.data));
    api.get("/billing/subscription").then((r) => setSubscription(r.data));
    api.get("/compliance/processing-register").then((r) => setActivities(r.data));
    api.get("/compliance/breaches").then((r) => setBreaches(r.data));
    loadDsars();
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (termFilter.system) p.set("system", termFilter.system);
    if (termFilter.q) p.set("q", termFilter.q);
    api.get(`/terminology?${p}`).then((r) => setTerms(r.data));
  }, [termFilter]);

  const loadDsars = () => api.get("/compliance/dsar").then((r) => setDsars(r.data));

  const subscribe = async (tierId) => {
    const r = await api.post("/billing/subscribe", { tier_id: tierId });
    setSubscription((s) => ({ ...s, tier_id: tierId, tier: r.data.tier, mrr: r.data.tier.price }));
    toast.success(`Subscription updated to ${r.data.tier.name}`);
  };

  const createDsar = async () => {
    const r = await api.post("/compliance/dsar", dsar);
    setDsars((d) => [...d, r.data.request]);
    toast.success("POPIA subject request registered");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Current tier" value={subscription?.tier?.name || "—"} testId="billing-tier-kpi" />
        <KpiCard label="Monthly recurring" value={`R${(subscription?.mrr || 0).toLocaleString()}`} testId="billing-mrr-kpi" />
        <KpiCard label="Active seats" value={subscription?.seats ?? "—"} testId="billing-seats-kpi" />
        <KpiCard label="Processing activities" value={activities.length} testId="processing-count-kpi" />
      </div>

      <div>
        <div className="eyebrow mb-2">§ Commercial model</div>
        <h2 className="font-display text-2xl font-semibold">SaaS tiers & interoperability services</h2>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {tiers.map((t) => (
          <Panel key={t.id} eyebrow={t.target} title={t.name} className={t.featured ? "border border-[color:var(--accent)]" : ""} testId={`tier-${t.id}`}
            action={t.featured ? <StatusPill status="ok">popular</StatusPill> : null}>
            <div className="flex items-baseline gap-1 mb-4"><span className="kpi-num">R{t.price.toLocaleString()}</span><span className="text-xs mono text-[color:var(--muted)]">{t.unit}</span></div>
            <div className="space-y-2 mb-5">
              {t.inclusions.map((i) => <div key={i} className="flex items-center gap-2 text-xs"><Check size={12} className="text-[color:var(--accent)]" /> {i}</div>)}
            </div>
            <button className={subscription?.tier_id === t.id ? "btn-outline w-full justify-center opacity-60" : "btn-ink w-full justify-center"} disabled={subscription?.tier_id === t.id} onClick={() => subscribe(t.id)} data-testid={`subscribe-${t.id}`}>
              {subscription?.tier_id === t.id ? "Current tier" : "Select tier"}
            </button>
          </Panel>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Panel eyebrow="§ Terminology services" title="ICD-10 · SNOMED CT · LOINC" className="col-span-12 lg:col-span-5" testId="terminology-panel">
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Field label="System"><select className="input-box" value={termFilter.system} onChange={(e) => setTermFilter({ ...termFilter, system: e.target.value })} data-testid="term-system">
              <option value="">All systems</option><option>ICD-10</option><option>SNOMED CT</option><option>LOINC</option>
            </select></Field>
            <Field label="Search"><input className="input-box" value={termFilter.q} onChange={(e) => setTermFilter({ ...termFilter, q: e.target.value })} data-testid="term-search" /></Field>
          </div>
          <div className="space-y-1">
            {terms.map((t) => (
              <div key={`${t.system}-${t.code}`} className="cell-border p-2 flex justify-between text-xs">
                <span>{t.display}</span><span className="mono text-[10px] text-[color:var(--muted)]">{t.system} {t.code}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="§ POPIA register" title="Processing activities" className="col-span-12 lg:col-span-4" testId="processing-panel">
          <div className="space-y-2">
            {activities.map((a) => (
              <div key={a.id} className="cell-border p-3">
                <div className="flex justify-between text-xs font-medium"><span>{a.purpose}</span><span className="mono text-[10px]">{a.section}</span></div>
                <div className="text-[11px] text-[color:var(--muted)] mt-1">{a.data_categories}</div>
                <div className="text-[10px] mono mt-2">{a.legal_basis} · retain {a.retention}</div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="§ Data subject rights" title="Requests & breach register" className="col-span-12 lg:col-span-3" testId="dsar-panel">
          <div className="grid grid-cols-2 gap-2 mb-4">
            <Field label="Patient"><select className="input-box" value={dsar.patient_id} onChange={(e) => setDsar({ ...dsar, patient_id: e.target.value })} data-testid="dsar-patient">
              {["pat-001", "pat-002", "pat-003", "pat-004"].map((p) => <option key={p}>{p}</option>)}
            </select></Field>
            <Field label="Type"><select className="input-box" value={dsar.type} onChange={(e) => setDsar({ ...dsar, type: e.target.value })} data-testid="dsar-type">
              {["access", "correction", "erasure"].map((t) => <option key={t}>{t}</option>)}
            </select></Field>
          </div>
          <button className="btn-ink w-full justify-center mb-4" onClick={createDsar} data-testid="dsar-create">Register request</button>
          <div className="space-y-1">
            {dsars.map((d) => (
              <div key={d.id} className="cell-border p-2 text-[10px] mono flex justify-between">
                <span>{d.type} · {d.patient_id}</span><StatusPill status={d.status === "completed" ? "ok" : "warn"}>{d.status}</StatusPill>
              </div>
            ))}
          </div>
          <div className="ruler my-4" />
          <div className="eyebrow mb-2">Breach notifications</div>
          {breaches.map((b) => (
            <div key={b.id} className="text-[11px] space-y-1">
              <div className="font-medium">{b.event}</div>
              <div className="text-[color:var(--muted)]">{b.description}</div>
              <StatusPill status="ok">{b.status}</StatusPill>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}
