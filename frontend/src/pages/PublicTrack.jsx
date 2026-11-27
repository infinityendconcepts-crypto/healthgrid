import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, Ambulance, CheckCircle2, ClipboardList, Clock, FlaskConical,
  MapPin, Pill, Search, ShieldCheck, Truck,
} from "lucide-react";

const ICONS = {
  clipboard: ClipboardList,
  check: CheckCircle2,
  ambulance: Ambulance,
  truck: Truck,
  pin: MapPin,
  lab: FlaskConical,
  pill: Pill,
};

const label = (value) => (value || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const when = (value) => (value ? new Date(value).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : null);

export default function PublicTrack() {
  const { id } = useParams();
  const nav = useNavigate();
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get(`/public/referral/${id}`)
      .then((res) => setR(res.data))
      .catch(() => setErr("Referral not found. Check the ID and try again."));
  }, [id]);

  const steps = r?.steps || [];
  const firstPending = steps.findIndex((s) => !s.at);
  const currentIndex = firstPending === -1 ? steps.length - 1 : firstPending;
  const doneCount = steps.filter((s) => s.at).length;
  const pct = r?.progress_pct ?? (steps.length ? Math.round((doneCount / steps.length) * 100) : 0);
  const current = steps[currentIndex];

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <div className="border-b" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1000px] mx-auto px-6 md:px-10 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => nav("/")} role="button">
            <div className="w-7 h-7 flex items-center justify-center" style={{ background: "var(--ink)", color: "#F5F4EE" }}>
              <span className="font-display font-bold text-sm">H</span>
            </div>
            <div>
              <div className="font-display text-lg font-semibold leading-none">HealthGrid<span style={{ color: "var(--accent-2)" }}>.</span>za</div>
              <div className="eyebrow leading-none mt-1">Public referral tracker</div>
            </div>
          </div>
          <button className="btn-ghost" onClick={() => nav("/track")} data-testid="track-search-another">
            <Search size={12} /> Find a referral
          </button>
        </div>
      </div>

      <div className="max-w-[1000px] mx-auto px-6 md:px-10 py-14">
        <div className="eyebrow mb-2">§ Referral · {id}</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Where is my referral?</h1>
        <p className="text-sm text-[color:var(--muted)] mt-3">Live progress for patients and families — updated by the clinic, hospital, ambulance service, lab and pharmacy.</p>

        {err && <div className="frame p-8 mt-10 text-center text-[color:var(--critical)]" data-testid="track-error">{err}</div>}

        {r && (
          <div className="mt-10 space-y-6">
            <div className="frame p-6">
              <div className="flex items-start justify-between flex-wrap gap-4">
                <div>
                  <div className="eyebrow mb-1">From → To</div>
                  <div className="font-display text-xl font-semibold wrap-anywhere">{r.from_facility} → {r.to_facility}</div>
                  <div className="mono text-[11px] text-[color:var(--muted)] mt-2">
                    Created {when(r.created_at) || "—"} · Updated {when(r.updated_at) || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`pill ${r.urgency === "critical" ? "pill-critical" : r.urgency === "urgent" ? "pill-urgent" : "pill-routine"}`}>{r.urgency}</span>
                  <span className="pill pill-info">{label(r.status)}</span>
                </div>
              </div>
              <div className="mt-5 flex items-center gap-3">
                <div className="flex-1 h-2" style={{ background: "var(--bg-grid)" }}>
                  <div className="h-full bar-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="mono text-xs text-[color:var(--muted)] shrink-0">{doneCount}/{steps.length} steps · {pct}%</span>
              </div>
            </div>

            <div className="frame-ink p-6">
              <div className="eyebrow text-[#9EA89B] mb-2">Right now</div>
              <div className="font-display text-2xl text-[#F5F4EE]" data-testid="track-current-stage">
                {current ? current.label : label(r.status)}
              </div>
              <div className="text-sm text-[#C3BFB1] mt-2 leading-relaxed">
                {current?.detail || r.next_update}
              </div>
              <div className="ruler mt-5 mb-4" style={{ opacity: 0.2 }} />
              <div className="flex items-start gap-2 text-xs text-[#C3BFB1]">
                <Clock size={13} className="shrink-0 mt-0.5" />
                <span data-testid="track-next-update">{r.next_update}</span>
              </div>
            </div>

            <div className="frame p-6">
              <div className="eyebrow mb-1">§ Step by step</div>
              <h2 className="font-display text-2xl font-semibold mb-6">Your referral journey</h2>
              <div className="tl-rail space-y-6" data-testid="track-steps">
                {steps.map((s, i) => {
                  const Icon = ICONS[s.icon] || ClipboardList;
                  const done = Boolean(s.at);
                  const isCurrent = i === currentIndex && !done;
                  return (
                    <div
                      key={`${s.key}-${i}`}
                      className={`tl-node ${done ? "done" : ""}`}
                      data-testid={`track-step-${s.key}`}
                      data-state={done ? "done" : isCurrent ? "current" : "pending"}
                    >
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-start gap-3 min-w-0">
                          <Icon size={15} className={`shrink-0 mt-0.5 ${done ? "text-[color:var(--accent)]" : isCurrent ? "text-[color:var(--accent-2)]" : "text-[color:var(--muted)]"}`} />
                          <div className="min-w-0">
                            <div className={`text-sm font-medium ${done || isCurrent ? "" : "text-[color:var(--muted)]"}`}>{s.label}</div>
                            <div className="text-xs text-[color:var(--muted)] mt-1 leading-relaxed wrap-anywhere">{s.detail}</div>
                            {s.note && <div className="text-xs mt-1 wrap-anywhere">{s.note}</div>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {done && <span className="pill pill-routine">Complete</span>}
                          {isCurrent && <span className="pill pill-urgent">In progress</span>}
                          {!done && !isCurrent && <span className="pill pill-neutral">Pending</span>}
                        </div>
                      </div>
                      <div className="text-[11px] mono text-[color:var(--muted)] mt-2 pl-8">
                        {when(s.at) || "Awaiting update"}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {r.timeline?.length > 0 && (
              <div className="frame p-6">
                <div className="eyebrow mb-1">§ Audit trail</div>
                <h2 className="font-display text-2xl font-semibold mb-5">All status updates</h2>
                <div className="space-y-2">
                  {[...r.timeline].reverse().map((t, i) => (
                    <div key={`${t.at}-${i}`} className="cell-border p-3 flex items-center justify-between gap-4 flex-wrap">
                      <div className="text-sm font-medium">{t.step ? label(t.step) : label(t.status)}</div>
                      <div className="mono text-[11px] text-[color:var(--muted)]">{when(t.at)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="frame p-6">
              <div className="eyebrow mb-2">§ Need help?</div>
              <div className="text-sm text-[color:var(--ink-2)] leading-relaxed">
                If this referral has not updated for more than a day, contact the referring clinic or call the provincial health line.
                Keep your referral number <span className="mono font-semibold">{r.id}</span> handy.
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] mono uppercase tracking-wider text-[color:var(--muted)]">
              <ShieldCheck size={12} /> No clinical details exposed · POPIA-respectful public view
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
