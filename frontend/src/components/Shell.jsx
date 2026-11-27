import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { LayoutGrid, Hospital, FileSearch, GitBranch, BrainCircuit, ShieldCheck, Network, Users, UserRoundPlus, LogOut, Activity, MessageSquare, Cloud, Globe, Gavel, Plug, Download, Layers } from "lucide-react";
import { toast } from "sonner";
import { api, clearAuth, getUser } from "@/lib/api";
import { useI18n, LANG_NAMES } from "@/lib/i18n";

const NAV = {
  doh: [
    { to: "/app/national", label: "nav_national", icon: LayoutGrid, tid: "nav-national" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/insights", label: "nav_insights", icon: BrainCircuit, tid: "nav-insights" },
    { to: "/app/outbreak", label: "nav_outbreak", icon: Activity, tid: "nav-outbreak" },
    { to: "/app/facilities", label: "nav_facilities", icon: Hospital, tid: "nav-facilities" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/notifications", label: "nav_notifications", icon: MessageSquare, tid: "nav-notifications" },
    { to: "/app/interop", label: "nav_interop", icon: Network, tid: "nav-interop" },
    { to: "/app/marketplace", label: "nav_marketplace", icon: Plug, tid: "nav-marketplace" },
    { to: "/app/incidents", label: "nav_incidents", icon: Gavel, tid: "nav-incidents" },
    { to: "/app/compliance", label: "nav_compliance", icon: ShieldCheck, tid: "nav-compliance" },
  ],
  hospital: [
    { to: "/app/facility", label: "nav_facility", icon: Hospital, tid: "nav-facility" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/notifications", label: "nav_notifications", icon: MessageSquare, tid: "nav-notifications" },
    { to: "/app/insights", label: "nav_insights", icon: BrainCircuit, tid: "nav-insights" },
    { to: "/app/incidents", label: "nav_incidents", icon: Gavel, tid: "nav-incidents" },
    { to: "/app/compliance", label: "nav_compliance", icon: ShieldCheck, tid: "nav-compliance" },
  ],
  hospital_admin: [
    { to: "/app/facility", label: "nav_facility", icon: Hospital, tid: "nav-facility" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/notifications", label: "nav_notifications", icon: MessageSquare, tid: "nav-notifications" },
    { to: "/app/insights", label: "nav_insights", icon: BrainCircuit, tid: "nav-insights" },
    { to: "/app/incidents", label: "nav_incidents", icon: Gavel, tid: "nav-incidents" },
    { to: "/app/compliance", label: "nav_compliance", icon: ShieldCheck, tid: "nav-compliance" },
  ],
  clinician: [
    { to: "/app/clinic", label: "nav_clinic", icon: Activity, tid: "nav-clinic" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/referrals/new", label: "nav_new_referral", icon: FileSearch, tid: "nav-new-referral" },
    { to: "/app/incidents", label: "nav_incidents", icon: Gavel, tid: "nav-incidents" },
  ],
  clinic: [
    { to: "/app/clinic", label: "nav_clinic", icon: Activity, tid: "nav-clinic" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/referrals/new", label: "nav_new_referral", icon: FileSearch, tid: "nav-new-referral" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/drafts", label: "nav_drafts", icon: Cloud, tid: "nav-drafts" },
    { to: "/app/notifications", label: "nav_notifications", icon: MessageSquare, tid: "nav-notifications" },
  ],
  chw: [
    { to: "/app/clinic", label: "nav_clinic", icon: Activity, tid: "nav-clinic" },
    { to: "/app/platform", label: "nav_platform", icon: Layers, tid: "nav-platform" },
    { to: "/app/patients", label: "nav_patients", icon: Users, tid: "nav-patients" },
    { to: "/app/patients/new", label: "nav_new_patient", icon: UserRoundPlus, tid: "nav-new-patient" },
    { to: "/app/referrals/new", label: "nav_new_referral", icon: FileSearch, tid: "nav-new-referral" },
    { to: "/app/referrals", label: "nav_referrals", icon: GitBranch, tid: "nav-referrals" },
    { to: "/app/drafts", label: "nav_drafts", icon: Cloud, tid: "nav-drafts" },
  ],
};

export default function Shell({ children }) {
  const navigate = useNavigate();
  const user = getUser();
  const role = user?.role || "doh";
  const items = NAV[role] || NAV.doh;
  const { lang, t, setLang, langs } = useI18n();

  const [exporting, setExporting] = React.useState(false);
  const download = async (path, name, msg) => {
    setExporting(true);
    try {
      const res = await api.get(path, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(msg);
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  const logout = () => {
    clearAuth();
    navigate("/");
  };

  return (
    <div className="min-h-screen flex" style={{ background: "var(--bg)" }}>
      {/* Sidebar */}
      <aside className="w-64 shrink-0 flex flex-col" style={{ background: "var(--ink)", color: "#E9E5D6" }} data-testid="sidebar">
        <div className="px-5 py-6 border-b border-[#1E2F37]">
          <div className="eyebrow text-[#9EA89B]">National Health</div>
          <div className="font-display text-xl font-semibold mt-1 text-[#F5F4EE]">HealthGrid<span className="text-[var(--accent-2)]">.</span>za</div>
          <div className="text-[10px] mono mt-1 text-[#8C9590]">NHI INTEROPERABILITY LAYER</div>
        </div>
        <nav className="flex-1 py-4 overflow-y-auto">
          {items.map(({ to, label, icon: Icon, tid }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`}
              data-testid={tid}
            >
              <Icon size={15} strokeWidth={1.6} />
              <span>{t(label)}</span>
            </NavLink>
          ))}
        </nav>

        {/* Lang switcher */}
        <div className="px-5 py-3 border-t border-[#1E2F37] flex items-center gap-2">
          <Globe size={12} className="text-[#9EA89B]" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="bg-transparent text-[11px] mono uppercase tracking-wider text-[#C3BFB1] flex-1 outline-none"
            data-testid="lang-switcher"
          >
            {langs.map((l) => <option key={l} value={l} style={{ color: "#000" }}>{LANG_NAMES[l]}</option>)}
          </select>
        </div>

        <div className="px-5 py-4 border-t border-[#1E2F37]">
          <div className="text-[11px] mono text-[#8C9590] uppercase tracking-wider">{role.replace("_", " ")}</div>
          <div className="text-sm text-[#F5F4EE] mt-1">{user?.name}</div>
          <div className="text-[11px] text-[#8C9590] mt-0.5">{user?.title}</div>
          <a href="/track" target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-2 text-[11px] mono text-[#C3BFB1] hover:text-[#F5F4EE] uppercase tracking-wider" data-testid="sidebar-patient-tracker">
            <FileSearch size={12} /> Patient referral tracker ↗
          </a>
          {["doh", "hospital_admin", "hospital"].includes(role) && (
            <>
              <button onClick={() => download("/admin/export", "healthgrid-africa-export", "Project JSON downloaded")} disabled={exporting} className="mt-3 flex items-center gap-2 text-[11px] mono text-[#C3BFB1] hover:text-[#F5F4EE] uppercase tracking-wider disabled:opacity-50" data-testid="export-project-btn">
                <Download size={12} /> {exporting ? "Exporting…" : "Download project JSON"}
              </button>
              <button onClick={() => download("/admin/export/fhir", "healthgrid-fhir-bundle", "FHIR data bundle downloaded")} disabled={exporting} className="mt-2 flex items-center gap-2 text-[11px] mono text-[#C3BFB1] hover:text-[#F5F4EE] uppercase tracking-wider disabled:opacity-50" data-testid="export-fhir-btn">
                <Download size={12} /> {exporting ? "Exporting…" : "Download data (FHIR)"}
              </button>
            </>
          )}
          <button onClick={logout} className="mt-3 flex items-center gap-2 text-[11px] mono text-[#C3BFB1] hover:text-[#F5F4EE] uppercase tracking-wider" data-testid="logout-btn">
            <LogOut size={12} /> {t("sign_out")}
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        <div className="px-8 py-3 border-b flex items-center justify-between" style={{ background: "var(--surface)", borderColor: "var(--line)" }}>
          <div className="flex items-center gap-6">
            <div className="eyebrow">REF // HGZA-{new Date().getFullYear()}-{String(new Date().getDate()).padStart(2, '0')}{String(new Date().getMonth() + 1).padStart(2, '0')}</div>
            <div className="hidden md:flex items-center gap-2 text-[11px] mono text-[color:var(--muted)] uppercase tracking-wider">
              <span className="tick">●</span> {t("operational")} · FHIR R4 · POPIA
            </div>
          </div>
          <div className="flex items-center gap-3 text-[11px] mono text-[color:var(--muted)] uppercase tracking-wider">
            <span>SAST {new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </div>

        <div className="p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}
