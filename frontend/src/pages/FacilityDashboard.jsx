import React, { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";
import { KpiCard, SectionTitle, StatusPill } from "@/components/Primitives";
import { AlertTriangle, TrendingDown } from "lucide-react";
import { Link } from "react-router-dom";

const FACILITY_BY_ROLE = {
  hospital: "fac-chb",
  hospital_admin: "fac-chb",
  clinician: "fac-gsh",
  chw: "fac-soweto-clinic",
};

export default function FacilityDashboard() {
  const user = getUser();
  const fid = user?.facility_id || FACILITY_BY_ROLE[user?.role] || "fac-chb";
  const [kpi, setKpi] = useState(null);
  const [referrals, setReferrals] = useState([]);

  useEffect(() => {
    api.get(`/kpis/facility/${fid}`).then((r) => setKpi(r.data));
    api.get(`/referrals?facility_id=${fid}`).then((r) => setReferrals(r.data));
  }, [fid]);

  if (!kpi) return null;
  const f = kpi.facility;
  const incoming = referrals.filter((r) => r.to_facility_id === fid);

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Facility Operations</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">{f.name}</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2">{f.type.replace("_", " ")} · {f.city}, {f.province}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard testId="fac-kpi-occ" label="Bed Occupancy" value={`${kpi.occupancy_pct}%`} sub={`${f.occupied_beds} / ${f.capacity_beds}`} />
        <KpiCard testId="fac-kpi-icu" label="ICU Occupancy" value={`${kpi.icu_occupancy_pct}%`} sub={`${f.icu_occupied} / ${f.icu_total}`} />
        <KpiCard testId="fac-kpi-er" label="ER Queue" value={f.er_queue} sub="patients waiting" />
        <KpiCard testId="fac-kpi-incoming" label="Incoming Referrals" value={kpi.incoming_referrals} sub="active flow" />
        <KpiCard testId="fac-kpi-noshow" label="Pred. No-Shows · 24h" value={kpi.predicted_no_shows_24h} sub="AI forecast" />
      </div>

      <div className="grid grid-cols-12 gap-4">
        {/* Incoming referrals */}
        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow="§ Triage queue" title="Incoming referrals" right={<Link to="/app/referrals" className="text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline" data-testid="view-all-referrals">View all →</Link>} />
          {incoming.length === 0 ? (
            <div className="text-sm text-[color:var(--muted)]">No incoming referrals.</div>
          ) : (
            <div className="space-y-2">
              {incoming.map((r) => (
                <Link to={`/app/referrals/${r.id}`} key={r.id} className="grid grid-cols-12 gap-3 p-3 cell-border hover:border-[color:var(--ink)] items-center" data-testid={`incoming-ref-${r.id}`}>
                  <div className="col-span-2 mono text-xs">{r.id}</div>
                  <div className="col-span-3 text-sm font-medium">{r.patient_name}</div>
                  <div className="col-span-2"><StatusPill status={r.urgency} /></div>
                  <div className="col-span-3 text-xs text-[color:var(--muted)] wrap-anywhere">{r.reason}</div>
                  <div className="col-span-2 flex justify-end"><StatusPill status={r.status}>{r.status.replace("_", " ")}</StatusPill></div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Stock */}
        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ Pharmacy" title="Low-stock watchlist" />
          {kpi.low_stock_items === 0 && <div className="text-sm text-[color:var(--muted)]">All medicines above 25% threshold.</div>}
          <div className="space-y-3">
            {kpi.stock_sample.map((s) => (
              <div key={s.id} className="cell-border p-3" data-testid={`stock-row-${s.medicine}`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm font-medium">{s.medicine}</div>
                  {s.days_to_stockout_forecast < 14 ? <AlertTriangle size={13} className="text-[color:var(--critical)]" /> : <TrendingDown size={13} className="text-[color:var(--muted)]" />}
                </div>
                <div className="h-2 bg-[color:var(--bg-grid)]">
                  <div className={`bar ${s.level_percent < 25 ? 'bar-critical' : s.level_percent < 50 ? 'bar-warn' : 'bar-accent'}`} style={{ width: `${s.level_percent}%` }} />
                </div>
                <div className="flex justify-between text-[11px] mono mt-2 text-[color:var(--muted)]">
                  <span>{s.level_percent}% stock</span>
                  <span>Forecast: {s.days_to_stockout_forecast}d</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Specialties */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Capabilities" title="Specialties on-site" />
        <div className="flex flex-wrap gap-2">
          {f.specialties.map((s) => (
            <span key={s} className="pill pill-routine" data-testid={`specialty-${s}`}>{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
