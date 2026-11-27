import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, GitBranch, BrainCircuit, Network, Activity, Building2, Search } from "lucide-react";
import { api } from "@/lib/api";

export default function Landing() {
  const navigate = useNavigate();
  const [refId, setRefId] = useState("");
  const [status, setStatus] = useState(null);
  const [kpi, setKpi] = useState(null);

  useEffect(() => {
    api.get("/").then((r) => setStatus(r.data)).catch(() => setStatus(null));
    api.get("/kpis/national").then((r) => setKpi(r.data)).catch(() => setKpi(null));
  }, []);

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      {/* Top nav */}
      <div className="border-b" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 flex items-center justify-center" style={{ background: "var(--ink)", color: "#F5F4EE" }}>
              <span className="font-display font-bold text-sm">H</span>
            </div>
            <div>
              <div className="font-display text-lg font-semibold leading-none">HealthGrid<span style={{ color: "var(--accent-2)" }}>.</span>za</div>
              <div className="eyebrow leading-none mt-1">National Health Interoperability</div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <a href="#modules" className="text-xs mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)]" data-testid="nav-modules">Modules</a>
            <a href="#nhi" className="text-xs mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)]" data-testid="nav-nhi">NHI Alignment</a>
            <button onClick={() => navigate("/track")} className="text-xs mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)]" data-testid="nav-track">Find My Referral</button>
            <button className="btn-ink" onClick={() => navigate("/login")} data-testid="cta-enter-platform">
              Enter Platform <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Hero */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 py-16 md:py-24 regmark relative">
        <div className="grid grid-cols-12 gap-8">
          <div className="col-span-12 lg:col-span-8">
            <div className="eyebrow mb-6 flex items-center gap-3">
              <span>National Health Interoperability Layer</span>
              <span style={{ color: "var(--accent-2)" }}>●</span>
              <span>FHIR R4 · POPIA-aligned</span>
            </div>
            <h1 className="font-display text-5xl md:text-7xl font-bold leading-[0.95] tracking-tight">
              The national<br />
              <span style={{ fontStyle: "italic", color: "var(--accent)" }}>nervous system</span>
              <br />
              of South African healthcare.
            </h1>
            <p className="mt-8 text-lg text-[color:var(--ink-2)] max-w-2xl leading-relaxed">
              HealthGrid is the interoperability layer that sits <em>above</em> clinics, hospitals, pharmacies, laboratories and ambulances —
              giving the Department of Health a single, real-time view of every patient journey, every referral, every stock-out and every queue.
            </p>
            <p className="mt-3 text-sm text-[color:var(--muted)] max-w-2xl">
              Not another hospital system. The layer that finally connects them all — built for NHI, POPIA-compliant, offline-first for rural Africa.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <button className="btn-ink" onClick={() => navigate("/login")} data-testid="hero-demo-btn">
                Enter the platform <ArrowRight size={14} />
              </button>
              <a href="#modules" className="btn-outline" data-testid="hero-modules-btn">
                See the architecture
              </a>
              <button onClick={() => navigate("/track")} className="btn-outline" data-testid="hero-find-referral">
                Find my referral
              </button>
              <div className="hidden md:flex items-center gap-2 text-xs mono uppercase tracking-wider text-[color:var(--muted)] ml-4">
                <span className="tick">●</span> Connected care across all nine provinces
              </div>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-4 lg:pl-8">
            <div className="frame p-6">
              <div className="eyebrow mb-3">Track a referral</div>
              <p className="text-sm text-[color:var(--ink-2)] mb-4">Enter a referral ID to see live status — for patients and family.</p>
              <div className="flex items-center gap-2 border-b border-[color:var(--line-2)] pb-2">
                <Search size={14} className="text-[color:var(--muted)]" />
                <input
                  className="input-line"
                  placeholder="REF-1000"
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  data-testid="public-ref-input"
                />
                <button className="btn-ghost" onClick={() => refId && navigate(`/track/${refId}`)} data-testid="public-ref-track-btn">
                  Track →
                </button>
              </div>
              <button onClick={() => navigate("/track")} className="mb-5 text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline" data-testid="hero-search-by-name">
                Or search by patient name →
              </button>
              <div className="ruler mt-6 mb-4" />
              <div className="eyebrow mb-2">Where to find your reference</div>
              <p className="text-xs text-[color:var(--muted)] leading-relaxed">Your referring clinic or hospital prints the REF number on the referral letter. Enter it above to follow each step of the journey.</p>
            </div>

            <div className="frame-ink p-6 mt-4">
              <div className="eyebrow text-[#9EA89B] mb-3">Status — Live</div>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[10px] mono uppercase tracking-wider text-[#9EA89B]">Service status</div>
                  <div className="font-display text-2xl text-[#F5F4EE] capitalize">{status?.status || "Connecting"}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] mono uppercase tracking-wider text-[#9EA89B]">Facilities connected</div>
                  <div className="kpi-num text-[#F5F4EE]">{kpi ? kpi.facilities_connected.toLocaleString() : "—"}</div>
                </div>
              </div>
              <div className="ruler mt-4 mb-3" style={{ opacity: 0.2 }} />
              <div className="text-xs text-[#C3BFB1] leading-relaxed">
                Consent-managed FHIR R4 exchanges across connected facilities. Every access is recorded in the POPIA audit trail.
              </div>
            </div>
          </div>
        </div>

        {/* Trust strip */}
        <div className="mt-16 border-t border-[color:var(--line)] pt-6 grid grid-cols-2 md:grid-cols-6 gap-6 text-[10px] mono uppercase tracking-[0.18em] text-[color:var(--muted)]">
          <div>HL7 FHIR R4</div>
          <div>POPIA — Compliant</div>
          <div>NHI Aligned</div>
          <div>SADC Exportable</div>
          <div>Offline-first</div>
          <div>ISO 27799</div>
        </div>
      </section>

      {/* Modules */}
      <section id="modules" className="border-t" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-20">
          <div className="grid grid-cols-12 gap-8 mb-12">
            <div className="col-span-12 md:col-span-5">
              <div className="eyebrow mb-3">§ 02 — The architecture</div>
              <h2 className="font-display text-4xl md:text-5xl font-semibold tracking-tight leading-[1.05]">
                Six modules.<br />One <span style={{ fontStyle: "italic", color: "var(--accent)" }}>national</span> infrastructure.
              </h2>
            </div>
            <div className="col-span-12 md:col-span-7 md:pt-4">
              <p className="text-base text-[color:var(--ink-2)] leading-relaxed">
                Most healthtech replaces a hospital system. HealthGrid does the opposite —
                it stitches existing systems into a single longitudinal patient record, a single referral flow,
                and a single operational intelligence layer for the Director-General's desk.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px" style={{ background: "var(--line)" }}>
            {[
              { n: "01", icon: Network, title: "Interoperability Layer", body: "FHIR R4 middleware. Connects DHIS2, JAC Pharmacy, Clinicom, Meditech, NHLS-LIS, medical aids. Consent-managed. Audit-trailed.", testId: "mod-interop" },
              { n: "02", icon: Activity, title: "Longitudinal Patient Record", body: "Aggregates encounters across clinic → district → tertiary → pharmacy → lab. One timeline. Portable. POPIA-respectful.", testId: "mod-record" },
              { n: "03", icon: BrainCircuit, title: "AI Operational Intelligence", body: "Predicts no-shows, stock-outs, overcrowding, outbreak signals, billing fraud. Built for the DG's morning brief.", testId: "mod-ai" },
              { n: "04", icon: GitBranch, title: "Smart Referrals & Queues", body: "Digital referrals with AI triage routing. Live capacity visibility. SMS / WhatsApp updates to patients and families.", testId: "mod-referrals" },
              { n: "05", icon: Building2, title: "Mobile Rural CHW App", body: "Offline-first. Low-bandwidth. WhatsApp-integrated. Android tablet. Multilingual (en, isiZulu, Afrikaans, isiXhosa).", testId: "mod-mobile" },
              { n: "06", icon: ShieldCheck, title: "Health GRC", body: "POPIA audit log, consent register, medico-legal flagging, equipment & pharmaceutical compliance, incident tracking.", testId: "mod-grc" },
            ].map(({ n, icon: Icon, title, body, testId }) => (
              <div key={n} className="p-7 md:p-8" style={{ background: "var(--surface)" }} data-testid={testId}>
                <div className="flex items-start justify-between mb-4">
                  <div className="text-[10px] mono uppercase tracking-[0.2em] text-[color:var(--muted)]">§ {n}</div>
                  <Icon size={18} strokeWidth={1.4} className="text-[color:var(--accent)]" />
                </div>
                <h3 className="font-display text-xl font-semibold mb-3 leading-tight">{title}</h3>
                <p className="text-sm text-[color:var(--ink-2)] leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* NHI alignment */}
      <section id="nhi" className="border-t" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-20">
          <div className="grid grid-cols-12 gap-8">
            <div className="col-span-12 md:col-span-5">
              <div className="eyebrow mb-3">§ 03 — Why now</div>
              <h2 className="font-display text-4xl md:text-5xl font-semibold tracking-tight leading-[1.05]">
                Built for the <span style={{ fontStyle: "italic", color: "var(--accent)" }}>NHI</span> direction —
                not against it.
              </h2>
              <p className="mt-6 text-base text-[color:var(--ink-2)] leading-relaxed">
                The Department of Health has been explicit: portable patient records, interoperable systems, and unified digital infrastructure are NHI prerequisites.
              </p>
              <p className="mt-3 text-sm text-[color:var(--muted)] leading-relaxed">
                We are not asking government to abandon Meditech, Clinicom, JAC or DHIS2. We are the layer that finally makes them speak.
              </p>
            </div>
            <div className="col-span-12 md:col-span-7">
              <div className="grid grid-cols-1 gap-4">
                {[
                  { k: "Patient records scattered across provinces", v: "Single longitudinal record, consent-managed" },
                  { k: "Paper-based referrals lost in transit", v: "Digital referrals with live tracking + SMS" },
                  { k: "Medicine stock-outs detected after the fact", v: "11-day forecast with auto-reallocation suggestions" },
                  { k: "Audit failures and medico-legal exposure", v: "Immutable POPIA audit trail per data access" },
                  { k: "Weak rural coordination, no offline support", v: "Android-first CHW app, offline-capable" },
                ].map((row, i) => (
                  <div key={i} className="grid grid-cols-2 gap-6 py-4 border-b" style={{ borderColor: "var(--line)" }}>
                    <div className="text-sm text-[color:var(--muted)] line-through decoration-[color:var(--critical)]/40">{row.k}</div>
                    <div className="text-sm text-[color:var(--ink)] font-medium flex items-start gap-2">
                      <span className="tick mt-0.5">→</span>
                      {row.v}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Track referral spotlight */}
      <section id="track" className="border-t" style={{ borderColor: "var(--line)", background: "var(--ink)", color: "#E9E5D6" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-20 grid grid-cols-12 gap-8">
          <div className="col-span-12 md:col-span-7">
            <div className="eyebrow text-[#9EA89B] mb-3">§ 04 — For the patient</div>
            <h2 className="font-display text-4xl md:text-5xl font-semibold tracking-tight leading-[1.05] text-[#F5F4EE]">
              "Where is my referral?"<br />
              <span style={{ fontStyle: "italic", color: "var(--accent-2)" }}>Answered in seconds.</span>
            </h2>
            <p className="mt-6 text-base text-[#C3BFB1] leading-relaxed max-w-xl">
              Every referral generates a public-trackable ID. Patients and family can check status by SMS, WhatsApp,
              or the public web — no login required, POPIA-respectful (no clinical detail exposed).
            </p>
          </div>
          <div className="col-span-12 md:col-span-5">
            <div className="border border-[#1E2F37] p-6">
              <div className="text-[10px] mono uppercase tracking-wider text-[#9EA89B] mb-2">REF-1003</div>
              <div className="font-display text-2xl text-[#F5F4EE] mb-4">Urgent — accepted by Groote Schuur</div>
              <div className="space-y-3 text-sm">
                {[["Created", "Khayelitsha Clinic", true], ["Accepted", "Groote Schuur", true], ["In transit", "EMS dispatched", true], ["Arrived", "—", false], ["Seen", "—", false]].map(([s, w, done], i) => (
                  <div key={i} className="flex items-center justify-between border-b border-[#1E2F37] pb-2">
                    <div className="flex items-center gap-3">
                      <span className={`inline-block w-2 h-2 rounded-full ${done ? 'bg-[var(--accent-2)]' : 'bg-[#3a4750]'}`} />
                      <span className={done ? 'text-[#F5F4EE]' : 'text-[#6c7780]'}>{s}</span>
                    </div>
                    <span className={`mono text-[11px] ${done ? 'text-[#C3BFB1]' : 'text-[#4a5560]'}`}>{w}</span>
                  </div>
                ))}
              </div>
              <button className="mt-5 text-[11px] mono uppercase tracking-wider text-[var(--accent-2)] hover:underline" onClick={() => navigate("/track/ref-1003")} data-testid="hero-track-example">
                Open live tracker →
              </button>
              <button className="mt-3 block text-[11px] mono uppercase tracking-wider text-[var(--accent-2)] hover:underline" onClick={() => navigate("/track")} data-testid="spotlight-search-patient">
                Search by patient name →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-20 text-center">
          <div className="eyebrow mb-4">§ 05 — Enter the platform</div>
          <h2 className="font-display text-4xl md:text-6xl font-semibold tracking-tight">
            Hospitals. Clinics. Patients. One platform.
          </h2>
          <p className="mt-6 text-base text-[color:var(--ink-2)] max-w-2xl mx-auto">
            Sign in as a hospital or clinic team member, or search as a patient or family member to follow a referral step by step.
          </p>
          <button className="btn-ink mt-8" onClick={() => navigate("/login")} data-testid="cta-bottom-enter">
            Sign in to the platform <ArrowRight size={14} />
          </button>
        </div>
      </section>

      <footer className="border-t" style={{ borderColor: "var(--line)" }}>
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-[10px] mono uppercase tracking-[0.18em] text-[color:var(--muted)]">
            HealthGrid Africa · National Health Interoperability Layer · POPIA-aligned · FHIR R4
          </div>
          <div className="text-[10px] mono uppercase tracking-[0.18em] text-[color:var(--muted)]">
            © {new Date().getFullYear()} · HGZA-REF-1.0
          </div>
        </div>
      </footer>
    </div>
  );
}
