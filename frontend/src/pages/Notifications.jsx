import React, { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, KpiCard } from "@/components/Primitives";
import { MessageSquare, Send, RefreshCw } from "lucide-react";

const DELIVERED = ["delivered", "sent", "accepted"];

const statusClass = (status) => {
  if (DELIVERED.includes(status)) return "pill pill-routine";
  if (status === "queued") return "pill pill-info";
  if (status === "failed") return "pill pill-critical";
  return "pill pill-neutral";
};

const detailOf = (error, fallback) => {
  const data = error?.response?.data?.detail;
  if (typeof data === "string") return data;
  if (data && typeof data === "object") return data.message || JSON.stringify(data);
  return fallback;
};

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [refs, setRefs] = useState([]);
  const [gateways, setGateways] = useState([]);
  const [form, setForm] = useState({ referral_id: "", channel: "sms", message: "" });
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get("/notifications").then((r) => setItems(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    api.get("/referrals").then((r) => setRefs(r.data)).catch(() => {});
    api.get("/notifications/gateways").then((r) => setGateways(r.data)).catch(() => setGateways([]));
  }, [load]);

  const send = async (e) => {
    e.preventDefault();
    if (!form.referral_id) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.post("/notifications/send", form);
      setItems((current) => [r.data, ...current]);
      setForm({ ...form, message: "" });
    } catch (e2) {
      setError(detailOf(e2, "Unable to send notification"));
    } finally {
      setBusy(false);
    }
  };

  const retry = async (id) => {
    setRetrying(id);
    setError("");
    try {
      const r = await api.post(`/notifications/${id}/retry`);
      setItems((current) => current.map((m) => (m.id === id ? r.data : m)));
    } catch (e2) {
      setError(detailOf(e2, "Unable to retry notification"));
    } finally {
      setRetrying("");
    }
  };

  const counts = {
    sms: items.filter((i) => i.channel === "sms").length,
    whatsapp: items.filter((i) => i.channel === "whatsapp").length,
    delivered: items.filter((i) => DELIVERED.includes(i.status)).length,
    queued: items.filter((i) => i.status === "queued").length,
    failed: items.filter((i) => i.status === "failed").length,
  };

  const visible = items.filter((m) => {
    if (filter === "all") return true;
    if (filter === "delivered") return DELIVERED.includes(m.status);
    return m.status === filter;
  });

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Patient Notifications · SMS / WhatsApp</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Keep patients in the loop.</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">
          Referral updates are dispatched through configured SMS and WhatsApp gateways. Messages without a connected gateway are held in the delivery queue; every attempt and its outcome is recorded.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="notification-gateways">
        {gateways.length === 0 && <span className="pill pill-neutral">Loading gateway status…</span>}
        {gateways.map((g) => (
          <span key={g.channel} className={`pill ${g.configured ? "pill-routine" : "pill-info"}`} data-testid={`gateway-${g.channel}`}>
            {g.channel.toUpperCase()} · {g.configured ? "Gateway connected" : "Delivery queue"}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard testId="notif-kpi-total" label="Messages logged" value={items.length} />
        <KpiCard testId="notif-kpi-sms" label="SMS" value={counts.sms} />
        <KpiCard testId="notif-kpi-wa" label="WhatsApp" value={counts.whatsapp} />
        <KpiCard testId="notif-kpi-delivered" label="Delivered" value={counts.delivered} sub={`${counts.queued} queued · ${counts.failed} failed`} />
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-5">
          <form onSubmit={send} className="frame p-6 space-y-4">
            <SectionTitle eyebrow="§ Compose" title="Send a notification" />
            <div>
              <label className="eyebrow block mb-2">Referral</label>
              <select className="input-box" value={form.referral_id} onChange={(e) => setForm({ ...form, referral_id: e.target.value })} data-testid="notif-referral">
                <option value="">— Select referral —</option>
                {refs.map((r) => <option key={r.id} value={r.id}>{`${r.id} · ${r.patient_name} → ${r.to_facility_name}`}</option>)}
              </select>
            </div>
            <div>
              <label className="eyebrow block mb-2">Channel</label>
              <div className="flex gap-2">
                {["sms", "whatsapp"].map((c) => (
                  <button key={c} type="button" onClick={() => setForm({ ...form, channel: c })} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${form.channel === c ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)]"}`} data-testid={`notif-channel-${c}`}>{c}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="eyebrow block mb-2">Message (optional — auto-generated if blank)</label>
              <textarea className="input-box" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Leave blank for the referral status template" data-testid="notif-message" />
            </div>
            {error && <div className="pill pill-critical wrap-anywhere" data-testid="notif-error">{error}</div>}
            <button type="submit" className="btn-ink" disabled={busy || !form.referral_id} data-testid="notif-send-btn"><Send size={13} /> {busy ? "Sending…" : "Send notification"}</button>
          </form>
        </div>

        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow="§ Log" title="Delivery log" />
          <div className="flex flex-wrap gap-2 mb-4">
            {[
              ["all", "All"], ["delivered", "Delivered"], ["queued", "Queued"], ["failed", "Failed"],
            ].map(([key, label]) => (
              <button key={key} type="button" onClick={() => setFilter(key)} className={`px-3 py-1.5 text-[10px] mono uppercase tracking-wider border ${filter === key ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)]"}`} data-testid={`notif-filter-${key}`}>{label}</button>
            ))}
          </div>
          <div className="space-y-3">
            {visible.length === 0 && <div className="text-sm text-[color:var(--muted)]">No notifications in this view.</div>}
            {visible.map((m) => (
              <div key={m.id} className="cell-border p-4" data-testid={`notif-${m.id}`}>
                <div className="flex items-start justify-between gap-2 mb-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <MessageSquare size={14} className="text-[color:var(--accent)]" />
                    <span className="pill pill-info">{m.channel}</span>
                    <span className="text-[11px] mono text-[color:var(--muted)]">{m.to_masked || m.to}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {m.provider && <span className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">{m.provider}</span>}
                    <span className={statusClass(m.status)} data-testid={`notif-status-${m.status}`}>{m.status}</span>
                  </div>
                </div>
                <div className="text-sm leading-relaxed">{m.message}</div>
                {m.error && <div className="text-xs pill-critical mt-2 wrap-anywhere">{m.error}</div>}
                <div className="flex items-center justify-between gap-3 mt-2 flex-wrap">
                  <div className="text-[10px] mono text-[color:var(--muted)]">{new Date(m.sent_at).toLocaleString("en-ZA")} · ref {m.referral_id}{m.retry_count ? ` · ${m.retry_count} retr${m.retry_count === 1 ? "y" : "ies"}` : ""}</div>
                  {(m.status === "failed" || m.status === "queued") && (
                    <button type="button" onClick={() => retry(m.id)} disabled={Boolean(retrying)} className="btn-ghost" data-testid={`notif-retry-${m.id}`}>
                      <RefreshCw size={12} /> {retrying === m.id ? "Retrying…" : "Retry"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
