import React, { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useParams, useNavigate } from "react-router-dom";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { ArrowLeft, BrainCircuit, ChevronRight, Send, Ban } from "lucide-react";

const ORDER = ["created", "accepted", "in_transit", "arrived", "seen"];
const TERMINAL = ["seen", "rejected"];

const maskPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 4 ? `+27 ** *** ${digits.slice(-4)}` : "Number not on file";
};

const NOTIFICATION_LABELS = {
  queued: "Queued for delivery",
  delivered: "Delivered",
  sent: "Sent",
  accepted: "Accepted by gateway",
  failed: "Failed — open delivery log",
};

export default function ReferralDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [ref, setRef] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sendingNotif, setSendingNotif] = useState(false);
  const [notifResult, setNotifResult] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [updatingStep, setUpdatingStep] = useState("");

  const load = useCallback(() => api.get(`/referrals/${id}`).then((r) => setRef(r.data)), [id]);
  useEffect(() => { load(); }, [load]);

  if (!ref) return null;

  const advance = async () => {
    const idx = ORDER.indexOf(ref.status);
    if (idx < 0 || idx >= ORDER.length - 1) return;
    setBusy(true);
    try {
      await api.patch(`/referrals/${id}/status`, { status: ORDER[idx + 1] });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const markStep = async (key) => {
    setUpdatingStep(key);
    try {
      await api.post(`/referrals/${id}/progress`, { step: key });
      await load();
    } finally {
      setUpdatingStep("");
    }
  };

  const sendNotification = async (channel) => {
    setSendingNotif(true);
    try {
      const r = await api.post("/notifications/send", { referral_id: id, channel });
      setNotifResult(r.data.status);
      setTimeout(() => setNotifResult(null), 4000);
    } catch (e) {
      setNotifResult("failed");
      setTimeout(() => setNotifResult(null), 4000);
    } finally {
      setSendingNotif(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    try {
      await api.post(`/referrals/${id}/reject`, { reason: rejectReason });
      await load();
      setRejecting(false);
      setRejectReason("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <button onClick={() => nav(-1)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="referral-back-btn">
        <ArrowLeft size={12} /> Back
      </button>

      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Referral · {ref.id}</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight" data-testid="referral-title">{ref.patient?.name}</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2">{ref.from_facility?.name} → {ref.to_facility?.name}</p>
        </div>
        <div className="flex gap-2">
          <StatusPill status={ref.urgency} testId="referral-urgency-pill">{ref.urgency}</StatusPill>
          <StatusPill status={ref.status} testId="referral-status-pill">{ref.status.replace("_", " ")}</StatusPill>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow="§ Reason" title="Clinical reason for referral" />
          <p className="text-base text-[color:var(--ink)] leading-relaxed">{ref.reason}</p>
          {ref.notes && <p className="text-sm text-[color:var(--muted)] mt-3">{ref.notes}</p>}

          {ref.ai_routing_explanation && (
            <div className="frame-ink p-5 mt-6">
              <div className="eyebrow text-[#9EA89B] mb-2 flex items-center gap-2"><BrainCircuit size={12} /> AI routing rationale</div>
              <div className="text-[#F5F4EE] text-sm leading-relaxed">{ref.ai_routing_explanation}</div>
            </div>
          )}

          <div className="ruler my-6" />
          <SectionTitle eyebrow="§ Receiving facility" title={ref.to_facility?.name} />
          <div className="grid grid-cols-3 gap-4 text-xs">
            <div><div className="eyebrow mb-1">Bed Occupancy</div><div className="kpi-num">{ref.to_facility?.capacity_beds ? Math.round((ref.to_facility.occupied_beds / ref.to_facility.capacity_beds) * 100) : 0}<span className="text-base">%</span></div></div>
            <div><div className="eyebrow mb-1">ICU Occupancy</div><div className="kpi-num">{ref.to_facility?.icu_total ? Math.round((ref.to_facility.icu_occupied / ref.to_facility.icu_total) * 100) : 0}<span className="text-base">%</span></div></div>
            <div><div className="eyebrow mb-1">ER Queue</div><div className="kpi-num">{ref.to_facility?.er_queue}</div></div>
          </div>

          {!TERMINAL.includes(ref.status) && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button className="btn-ink" onClick={advance} disabled={busy} data-testid="advance-status-btn">
                <ChevronRight size={14} /> Advance to "{ORDER[ORDER.indexOf(ref.status) + 1]?.replace("_", " ")}"
              </button>
              <button className="btn-outline" onClick={() => setRejecting(true)} disabled={busy || rejecting} data-testid="reject-referral-btn">
                <Ban size={13} /> Reject referral
              </button>
            </div>
          )}

          {ref.status === "rejected" && (
            <div className="frame-ink p-5 mt-6" data-testid="rejection-banner">
              <div className="eyebrow text-[#9EA89B] mb-2">Referral declined</div>
              <div className="text-sm text-[#F5F4EE] leading-relaxed">{ref.rejection_reason || "No reason recorded."}</div>
              {ref.rerouted_to && <div className="text-xs text-[#C3BFB1] mt-2">Suggested alternative: {ref.rerouted_to}</div>}
            </div>
          )}

          {rejecting && (
            <div className="frame p-4 mt-4 space-y-3" data-testid="reject-form">
              <label className="eyebrow block">Reason for rejection</label>
              <textarea className="input-box" rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Clinical or capacity reason for declining this referral" data-testid="reject-reason" />
              <div className="flex gap-2">
                <button className="btn-ink" onClick={reject} disabled={busy || rejectReason.trim().length < 5} data-testid="confirm-reject-btn">Confirm rejection</button>
                <button className="btn-outline" onClick={() => { setRejecting(false); setRejectReason(""); }} disabled={busy}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ Timeline" title="Status history" />
          <div className="tl-rail space-y-5">
            {ref.timeline?.map((t, i) => (
              <div key={i} className={`tl-node ${i === ref.timeline.length - 1 ? "done" : "done"}`}>
                <div className="text-sm font-medium capitalize">{t.status.replace("_", " ")}</div>
                <div className="text-[11px] mono text-[color:var(--muted)] mt-0.5">{new Date(t.at).toLocaleString('en-ZA')}</div>
              </div>
            ))}
          </div>

          <div className="ruler my-6" />
          <SectionTitle eyebrow="§ Patient tracker" title="Step-by-step updates" />
          <p className="text-xs text-[color:var(--muted)] mb-3">Mark a step complete to update what the patient and family can see.</p>
          <div className="space-y-2">
            {(ref.steps || []).map((s) => (
              <div key={s.key} className="cell-border p-3 flex items-center justify-between gap-3 flex-wrap" data-testid={`staff-step-${s.key}`}>
                <div className="min-w-0">
                  <div className="text-sm font-medium wrap-anywhere">{s.label}</div>
                  <div className="text-[11px] mono text-[color:var(--muted)] mt-1">{s.at ? new Date(s.at).toLocaleString('en-ZA') : "Pending"}</div>
                </div>
                {s.at ? (
                  <span className="pill pill-routine shrink-0">Done</span>
                ) : (
                  <button onClick={() => markStep(s.key)} disabled={Boolean(updatingStep)} className="btn-ghost shrink-0" data-testid={`progress-btn-${s.key}`}>
                    {updatingStep === s.key ? "Saving…" : "Mark done"}
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="ruler my-6" />
          <SectionTitle eyebrow="§ Patient notification" title="SMS / WhatsApp preview" />
          <div className="cell-border p-4 text-sm leading-relaxed">
            <div className="text-[11px] mono text-[color:var(--muted)] mb-2">{maskPhone(ref.patient?.phone)} · HealthGrid.za</div>
            <div>Hello {ref.patient?.name?.split(" ")[0]}, your referral to {ref.to_facility?.name} is now <strong>{ref.status.replace("_", " ")}</strong>. Track status anytime: HealthGrid.za/track/{ref.id}</div>
            {!ref.patient?.phone && <div className="text-xs text-[color:var(--critical)] mt-2">No mobile number on file. <button className="underline" onClick={() => nav(`/app/patients/${ref.patient?.id}/edit`)}>Add a contact number</button> before sending.</div>}
          </div>
          <div className="flex gap-2 mt-3 flex-wrap">
            <button onClick={() => sendNotification("sms")} disabled={sendingNotif || !ref.patient?.phone} className="btn-outline" data-testid="send-sms-btn">
              <Send size={12} /> {sendingNotif ? "Sending…" : "Send SMS"}
            </button>
            <button onClick={() => sendNotification("whatsapp")} disabled={sendingNotif || !ref.patient?.phone} className="btn-outline" data-testid="send-wa-btn">
              <Send size={12} /> Send WhatsApp
            </button>
            {notifResult && <span className={`pill ${notifResult === "failed" ? "pill-critical" : "pill-routine"} self-center`} data-testid="notif-sent-toast">{NOTIFICATION_LABELS[notifResult] || notifResult}</span>}
          </div>
        </div>
      </div>

      {/* Patient quick info */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Patient" title="Summary" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
          <div><div className="eyebrow mb-1">Name</div><div>{ref.patient?.name}</div></div>
          <div><div className="eyebrow mb-1">National ID</div><div className="mono text-xs">{ref.patient?.national_id}</div></div>
          <div><div className="eyebrow mb-1">DOB</div><div className="mono text-xs">{ref.patient?.dob}</div></div>
          <div><div className="eyebrow mb-1">Province</div><div>{ref.patient?.province}</div></div>
          <div><div className="eyebrow mb-1">Allergies</div><div className="text-xs">{ref.patient?.allergies?.join(", ") || "None recorded"}</div></div>
        </div>
        <button className="btn-outline mt-4" onClick={() => nav(`/app/patients/${ref.patient?.id}`)} data-testid="view-patient-record">
          View longitudinal record →
        </button>
      </div>
    </div>
  );
}
