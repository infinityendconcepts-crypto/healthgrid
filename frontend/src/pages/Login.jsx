import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setToken, saveUser } from "@/lib/api";
import { ArrowRight, ShieldCheck, Building2, HeartPulse, Landmark, Search } from "lucide-react";

const ROLE_LABEL = {
  doh: "Department of Health",
  hospital_admin: "Hospital Admin",
  hospital: "Hospital",
  clinician: "Hospital Clinician",
  chw: "Community Health Worker",
  clinic: "Clinic",
};

const LANDING_BY_ROLE = {
  doh: "/app/national",
  hospital_admin: "/app/facility",
  hospital: "/app/facility",
  clinician: "/app/clinic",
  chw: "/app/clinic",
  clinic: "/app/clinic",
};

const GROUPS = [
  {
    title: "Hospital logins",
    hint: "Bed management, referrals, pharmacy",
    icon: Building2,
    roles: ["hospital", "hospital_admin"],
  },
  {
    title: "Clinic logins",
    hint: "Patient roster, triage, referrals",
    icon: HeartPulse,
    roles: ["clinic", "chw"],
  },
  {
    title: "National & clinical",
    hint: "Oversight and bedside care",
    icon: Landmark,
    roles: ["doh", "clinician"],
  },
];

export default function Login() {
  const [accounts, setAccounts] = useState([]);
  const [email, setEmail] = useState("doh@healthgrid.za");
  const [password, setPassword] = useState("demo1234");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/auth/demo-accounts").then((r) => setAccounts(r.data)).catch(() => setAccounts([]));
  }, []);

  const submit = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setErr("");
    try {
      const r = await api.post("/auth/login", { email, password });
      setToken(r.data.token);
      saveUser(r.data.user);
      navigate(LANDING_BY_ROLE[r.data.user.role] || "/app/national");
    } catch (e2) {
      setErr("Invalid credentials");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2" style={{ background: "var(--bg)" }}>
      {/* Left: form */}
      <div className="flex flex-col px-8 md:px-16 py-10">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate("/")} role="button">
          <div className="w-7 h-7 flex items-center justify-center" style={{ background: "var(--ink)", color: "#F5F4EE" }}>
            <span className="font-display font-bold text-sm">H</span>
          </div>
          <div>
            <div className="font-display text-lg font-semibold leading-none">HealthGrid<span style={{ color: "var(--accent-2)" }}>.</span>za</div>
            <div className="eyebrow leading-none mt-1">National Health Interoperability</div>
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center max-w-md w-full mx-auto lg:mx-0 py-12">
          <div className="eyebrow mb-3">§ Sign in</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold leading-tight tracking-tight">
            Enter the<br />
            <span style={{ fontStyle: "italic", color: "var(--accent)" }}>control room</span>.
          </h1>
          <p className="mt-4 text-sm text-[color:var(--muted)] leading-relaxed">
            Sign in with your HealthGrid account. Access is role-based and every session is audit logged.
          </p>

          <form onSubmit={submit} className="mt-8 space-y-5" data-testid="login-form">
            <div>
              <label className="eyebrow block mb-2">Email</label>
              <input className="input-line" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" autoComplete="username" />
            </div>
            <div>
              <label className="eyebrow block mb-2">Password</label>
              <input type="password" className="input-line" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password" autoComplete="current-password" />
            </div>
            {err && <div className="pill pill-critical" data-testid="login-error">{err}</div>}
            <button type="submit" disabled={loading} className="btn-ink" data-testid="login-submit">
              {loading ? "Signing in…" : "Sign in"} <ArrowRight size={14} />
            </button>
          </form>

          <div className="mt-10 ruler" />
          <div className="mt-6 flex items-center gap-2 text-[11px] mono uppercase tracking-wider text-[color:var(--muted)]">
            <ShieldCheck size={12} /> Session secured · POPIA audit logged
          </div>
          <button
            onClick={() => navigate("/track")}
            className="mt-5 inline-flex items-center gap-2 text-[12px] font-medium text-[color:var(--accent)] hover:underline self-start"
            data-testid="login-patient-track"
          >
            <Search size={13} /> Patient or family member? Track a referral →
          </button>
        </div>
      </div>

      {/* Right: workspace accounts grouped by facility type */}
      <div className="border-t lg:border-t-0 lg:border-l flex flex-col" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
        <div className="px-8 md:px-10 py-10 flex-1 flex flex-col min-h-0">
          <div className="eyebrow mb-3">§ Workspace access</div>
          <h2 className="font-display text-2xl font-semibold tracking-tight mb-1">Every facility has a view.</h2>
          <p className="text-sm text-[color:var(--muted)] mb-8">Select an account to prepare sign-in, then confirm with its credentials. Access is scoped to the role and facility shown.</p>

          <div className="space-y-8">
            {GROUPS.map(({ title, hint, icon: Icon, roles }) => {
              const group = accounts.filter((a) => roles.includes(a.role));
              if (!group.length) return null;
              return (
                <section key={title} data-testid={`login-group-${roles[0]}`}>
                  <div className="flex items-center gap-2 mb-3">
                    <Icon size={14} className="text-[color:var(--accent)]" />
                    <h3 className="font-display text-lg font-semibold">{title}</h3>
                    <span className="text-[11px] text-[color:var(--muted)]">· {hint}</span>
                  </div>
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {group.map((a) => (
                      <button
                        key={a.email}
                        onClick={() => { setEmail(a.email); setPassword(a.password); setErr(""); }}
                        className="w-full text-left p-4 frame hover:border-[color:var(--ink)] transition-colors group"
                        data-testid={`demo-role-${a.role}`}
                        data-email={a.email}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="eyebrow mb-1">{ROLE_LABEL[a.role] || a.role}</div>
                            <div className="font-display text-base font-semibold wrap-anywhere">{a.name}</div>
                            <div className="text-xs text-[color:var(--muted)] mt-1 wrap-anywhere">{a.title}</div>
                          </div>
                          <div className="text-[10px] mono uppercase tracking-wider text-[color:var(--muted)] group-hover:text-[color:var(--accent)] shrink-0">
                            →
                          </div>
                        </div>
                        <div className="ruler mt-3 mb-2" />
                        <div className="text-[11px] mono wrap-anywhere text-[color:var(--accent)]">{a.email}</div>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
