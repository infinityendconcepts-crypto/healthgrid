import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { ArrowLeft, ArrowRight, ClipboardList, Search, ShieldCheck, UserRound } from "lucide-react";

const EXAMPLES = ["Thabo Mahlangu", "Lerato Sithole", "ref-1002", "Aaliyah Patel"];

const label = (value) => (value || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function PatientPortal() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("patient");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const search = async (term = q) => {
    if (!term.trim()) {
      setErr("Enter a patient name, national ID, or referral number.");
      return;
    }
    setLoading(true);
    setErr("");
    try {
      const r = await api.get("/public/patients/search", { params: { q: term.trim() } });
      setResults(r.data);
    } catch {
      setErr("Search is unavailable right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const submit = (e) => {
    e?.preventDefault();
    search();
  };

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <div className="border-b" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1100px] mx-auto px-6 md:px-10 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate("/")} role="button">
            <div className="w-7 h-7 flex items-center justify-center" style={{ background: "var(--ink)", color: "#F5F4EE" }}>
              <span className="font-display font-bold text-sm">H</span>
            </div>
            <div>
              <div className="font-display text-lg font-semibold leading-none">HealthGrid<span style={{ color: "var(--accent-2)" }}>.</span>za</div>
              <div className="eyebrow leading-none mt-1">Patient referral tracker</div>
            </div>
          </div>
          <button className="btn-ghost" onClick={() => navigate("/")} data-testid="portal-home">
            <ArrowLeft size={12} /> Home
          </button>
        </div>
      </div>

      <div className="max-w-[1100px] mx-auto px-6 md:px-10 py-14">
        <div className="eyebrow mb-2">§ For patients & families</div>
        <h1 className="font-display text-4xl md:text-6xl font-semibold tracking-tight leading-[1.05]">
          Find your referral.<br />
          <span style={{ fontStyle: "italic", color: "var(--accent)" }}>Follow every step.</span>
        </h1>
        <p className="mt-6 text-base text-[color:var(--ink-2)] max-w-2xl leading-relaxed">
          Search by patient name, national ID or referral number to see where a referral is right now — including ambulance pickup,
          lab tests and medicine delivery. No login needed.
        </p>

        <div className="frame p-6 md:p-8 mt-10">
          <div className="flex gap-1 mb-6">
            {[
              { key: "patient", label: "Patient name or ID" },
              { key: "reference", label: "Referral number" },
            ].map((m) => (
              <button
                key={m.key}
                onClick={() => { setMode(m.key); setResults(null); setErr(""); }}
                className={`px-4 py-2 text-[11px] mono uppercase tracking-wider border ${mode === m.key ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"}`}
                data-testid={`portal-mode-${m.key}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3">
            <div className="flex items-center gap-3 px-4 py-3 border flex-1 min-w-0" style={{ borderColor: "var(--line-2)" }}>
              {mode === "patient" ? <UserRound size={16} className="text-[color:var(--muted)] shrink-0" /> : <ClipboardList size={16} className="text-[color:var(--muted)] shrink-0" />}
              <input
                className="bg-transparent text-sm outline-none w-full min-w-0"
                placeholder={mode === "patient" ? "e.g. Thabo Mahlangu" : "e.g. ref-1000"}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                data-testid="portal-search-input"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-ink justify-center" data-testid="portal-search-btn">
              <Search size={14} /> {loading ? "Searching…" : "Find referral"}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="eyebrow mr-1">Try:</span>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                onClick={() => { setQ(example); search(example); }}
                className="text-[11px] mono px-3 py-1.5 border border-[color:var(--line)] hover:border-[color:var(--ink)] text-[color:var(--accent)]"
                data-testid={`portal-example-${example}`}
              >
                {example}
              </button>
            ))}
          </div>
          {err && <div className="pill pill-critical mt-5" data-testid="portal-error">{err}</div>}
        </div>

        {results && (
          <div className="mt-10 space-y-5" data-testid="portal-results">
            <div className="flex items-end justify-between flex-wrap gap-3">
              <h2 className="font-display text-2xl font-semibold">
                {results.length ? `${results.length} patient${results.length === 1 ? "" : "s"} found` : "No referrals found"}
              </h2>
              <span className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)]">Results are read-only</span>
            </div>

            {results.length === 0 && (
              <div className="frame p-8 text-sm text-[color:var(--muted)]" data-testid="portal-empty">
                Check the spelling, or try one of the example searches above. You can also search by the referral number from your SMS.
              </div>
            )}

            {results.map((patient) => (
              <div key={patient.patient_id} className="frame p-6" data-testid={`portal-patient-${patient.patient_id}`}>
                <div className="flex items-start justify-between flex-wrap gap-3 mb-5">
                  <div>
                    <div className="eyebrow mb-1">Patient</div>
                    <div className="font-display text-xl font-semibold">{patient.patient_name}</div>
                    <div className="mono text-[11px] text-[color:var(--muted)] mt-1">{patient.national_id}</div>
                  </div>
                  <span className="pill pill-info">{patient.referrals.length} referral{patient.referrals.length === 1 ? "" : "s"}</span>
                </div>

                <div className="space-y-3">
                  {patient.referrals.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => navigate(`/track/${r.id}`)}
                      className="w-full text-left cell-border p-4 hover:border-[color:var(--ink)] transition-colors"
                      data-testid={`portal-referral-${r.id}`}
                    >
                      <div className="flex items-start justify-between flex-wrap gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="mono text-xs font-semibold text-[color:var(--accent)]">{r.id}</span>
                            <span className={`pill ${r.urgency === "critical" ? "pill-critical" : r.urgency === "urgent" ? "pill-urgent" : "pill-routine"}`}>{r.urgency}</span>
                            <span className="pill pill-info">{label(r.status)}</span>
                          </div>
                          <div className="text-sm mt-2 wrap-anywhere">{r.from_facility} <span className="text-[color:var(--muted)]">→</span> {r.to_facility}</div>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] shrink-0">
                          View progress <ArrowRight size={13} />
                        </div>
                      </div>
                      <div className="mt-4 flex items-center gap-3">
                        <div className="flex-1 h-1.5" style={{ background: "var(--bg-grid)" }}>
                          <div className="h-full bar-accent" style={{ width: `${r.progress_pct || 0}%` }} />
                        </div>
                        <span className="mono text-[11px] text-[color:var(--muted)]">{r.progress_pct || 0}%</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-12 flex items-center gap-2 text-[11px] mono uppercase tracking-wider text-[color:var(--muted)]">
          <ShieldCheck size={12} /> Only routing updates are shown · No clinical details exposed · POPIA-respectful
        </div>
      </div>
    </div>
  );
}
