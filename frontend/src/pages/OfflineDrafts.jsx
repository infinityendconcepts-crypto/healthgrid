import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill, KpiCard } from "@/components/Primitives";
import { WifiOff, Wifi, Upload, Trash2, Save, RefreshCw } from "lucide-react";

const STORAGE_KEY = "hg_offline_drafts";

const loadDrafts = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; } };
const saveDrafts = (d) => localStorage.setItem(STORAGE_KEY, JSON.stringify(d));

export default function OfflineDrafts() {
  const [online, setOnline] = useState(navigator.onLine);
  const [drafts, setDrafts] = useState(loadDrafts());
  const [patients, setPatients] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [form, setForm] = useState({ patient_id: "", reason: "", urgency: "urgent", from_facility_id: "", to_facility_id: "" });
  const [syncing, setSyncing] = useState(false);
  const [syncedCount, setSyncedCount] = useState(0);
  const [failureCount, setFailureCount] = useState(0);

  const draftsRef = useRef(drafts);
  const onlineRef = useRef(online);
  const wasOnlineRef = useRef(online);
  const syncRef = useRef(null);
  draftsRef.current = drafts;
  onlineRef.current = online;

  const sync = useCallback(async () => {
    if (!onlineRef.current || draftsRef.current.length === 0 || syncRef.current?.running) return;
    syncRef.current = { running: true, run: syncRef.current?.run };
    setSyncing(true);
    const remaining = [];
    let succeeded = 0;
    let failed = 0;
    for (const d of draftsRef.current) {
      try {
        await api.post("/referrals", {
          client_ref: d.local_id,
          patient_id: d.patient_id,
          reason: d.reason,
          urgency: d.urgency,
          from_facility_id: d.from_facility_id,
          to_facility_id: d.to_facility_id,
          services: [],
        });
        succeeded += 1;
      } catch {
        failed += 1;
        remaining.push({ ...d, status: "failed" });
      }
    }
    setDrafts(remaining);
    saveDrafts(remaining);
    setSyncedCount((n) => n + succeeded);
    setFailureCount(failed);
    setSyncing(false);
    syncRef.current = { running: false, run: sync };
  }, []);
  syncRef.current = { ...(syncRef.current || {}), run: sync };

  useEffect(() => {
    const on = () => {
      onlineRef.current = true;
      setOnline(true);
      if (!wasOnlineRef.current && draftsRef.current.length) syncRef.current?.run?.();
      wasOnlineRef.current = true;
    };
    const off = () => {
      onlineRef.current = false;
      setOnline(false);
      wasOnlineRef.current = false;
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    if (online) {
      api.get("/patients").then((r) => setPatients(r.data)).catch(() => {});
      api.get("/facilities").then((r) => setFacilities(r.data)).catch(() => {});
    }
  }, [online]);

  const addDraft = (e) => {
    e.preventDefault();
    if (!form.patient_id || !form.reason || !form.from_facility_id || !form.to_facility_id) return;
    const d = { ...form, local_id: `draft-${Date.now()}`, created_at: new Date().toISOString(), status: "queued" };
    const next = [d, ...drafts];
    setDrafts(next);
    saveDrafts(next);
    setFailureCount(0);
    setForm({ patient_id: "", reason: "", urgency: "urgent", from_facility_id: form.from_facility_id, to_facility_id: form.to_facility_id });
  };

  const remove = (local_id) => {
    const next = drafts.filter((d) => d.local_id !== local_id);
    setDrafts(next);
    saveDrafts(next);
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Offline / Rural Mode</div>
          <h1 className="font-display text-4xl md:text-5xl tracking-tight">CHW offline drafts</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Queue referrals locally when offline. They sync automatically when connectivity returns, and each draft carries a client reference so a retry never creates a duplicate referral.</p>
        </div>
        <div className="flex items-center gap-2">
          {online ? (
            <span className="pill pill-routine" data-testid="online-pill"><Wifi size={11} className="inline mr-1" /> Online</span>
          ) : (
            <span className="pill pill-critical" data-testid="offline-pill"><WifiOff size={11} className="inline mr-1" /> Offline</span>
          )}
          <button className="btn-ink" onClick={sync} disabled={!online || drafts.length === 0 || syncing} data-testid="sync-drafts-btn">
            <Upload size={13} /> {syncing ? "Syncing…" : `Sync ${drafts.length} draft${drafts.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard testId="drafts-kpi-queued" label="Queued locally" value={drafts.length} sub="awaiting sync" />
        <KpiCard testId="drafts-kpi-synced" label="Synced this session" value={syncedCount} sub="written as referrals" />
        <KpiCard testId="drafts-kpi-failed" label="Failed retries" value={failureCount} sub={failureCount ? "retry from the queue" : "no failures"} />
        <KpiCard testId="drafts-kpi-storage" label="Local cache" value="Browser" sub="persisted between visits" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <form onSubmit={addDraft} className="col-span-12 lg:col-span-5 frame p-6 space-y-4">
          <SectionTitle eyebrow="§ New draft" title="Save referral locally" />
          <div>
            <label className="eyebrow block mb-2">Patient</label>
            <select className="input-box" value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} data-testid="draft-patient">
              <option value="">— Select —</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="eyebrow block mb-2">Reason</label>
            <textarea className="input-box" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="draft-reason" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="eyebrow block mb-2">From</label>
              <select className="input-box" value={form.from_facility_id} onChange={(e) => setForm({ ...form, from_facility_id: e.target.value })} data-testid="draft-from">
                <option value="">—</option>
                {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
            <div>
              <label className="eyebrow block mb-2">To</label>
              <select className="input-box" value={form.to_facility_id} onChange={(e) => setForm({ ...form, to_facility_id: e.target.value })} data-testid="draft-to">
                <option value="">—</option>
                {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="eyebrow block mb-2">Urgency</label>
            <div className="flex gap-2">
              {["routine", "urgent", "critical"].map((u) => (
                <button key={u} type="button" onClick={() => setForm({ ...form, urgency: u })} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${form.urgency === u ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)]"}`} data-testid={`draft-urg-${u}`}>{u}</button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn-ink" data-testid="draft-save-btn"><Save size={13} /> Save offline</button>
        </form>

        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow="§ Queue" title={`${drafts.length} draft${drafts.length === 1 ? "" : "s"} pending sync`} />
          {drafts.length === 0 ? (
            <div className="text-sm text-[color:var(--muted)]">No drafts queued. Drafts you save offline will appear here.</div>
          ) : (
            <div className="space-y-3">
              {drafts.map((d) => (
                <div key={d.local_id} className="cell-border p-4" data-testid={`draft-${d.local_id}`}>
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] mono text-[color:var(--muted)]">{d.local_id}</span>
                      <StatusPill status={d.urgency}>{d.urgency}</StatusPill>
                      {d.status === "failed" && <StatusPill status="critical">failed</StatusPill>}
                    </div>
                    <div className="flex items-center gap-2">
                      {d.status === "failed" && (
                        <button onClick={sync} disabled={!online || syncing} className="btn-ghost" data-testid={`draft-retry-${d.local_id}`}><RefreshCw size={12} /> Retry</button>
                      )}
                      <button onClick={() => remove(d.local_id)} className="text-[color:var(--muted)] hover:text-[color:var(--critical)]" data-testid={`draft-remove-${d.local_id}`}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="text-sm text-[color:var(--ink-2)]">{d.reason}</div>
                  <div className="text-[10px] mono text-[color:var(--muted)] mt-2">{d.from_facility_id} → {d.to_facility_id} · {new Date(d.created_at).toLocaleString("en-ZA")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
