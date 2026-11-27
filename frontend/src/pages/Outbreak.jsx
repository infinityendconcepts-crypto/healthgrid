import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill, KpiCard } from "@/components/Primitives";
import { SAMapReal } from "@/components/SAMapReal";
import { ArrowLeft, MapPin } from "lucide-react";

const SYNDROMES = ["diarrhoeal", "respiratory_ili", "fever_rash", "meningitis_suspect", "vector_borne"];
const SYNDROME_LABEL = {
  diarrhoeal: "Diarrhoeal",
  respiratory_ili: "Respiratory / ILI",
  fever_rash: "Fever + Rash",
  meningitis_suspect: "Meningitis (susp.)",
  vector_borne: "Vector-borne",
};

export default function Outbreak() {
  const [summary, setSummary] = useState([]);
  const [series, setSeries] = useState([]);
  const [syndrome, setSyndrome] = useState("diarrhoeal");
  const [facilities, setFacilities] = useState([]);
  const [selectedProvince, setSelectedProvince] = useState(null);
  const [drilldown, setDrilldown] = useState(null);
  const [drillLoading, setDrillLoading] = useState(false);

  useEffect(() => {
    api.get("/outbreak/summary").then((r) => setSummary(r.data));
    api.get("/facilities").then((r) => setFacilities(r.data));
  }, []);

  useEffect(() => {
    api.get(`/outbreak?syndrome=${syndrome}`).then((r) => setSeries(r.data));
  }, [syndrome]);

  useEffect(() => {
    if (!selectedProvince) { setDrilldown(null); return; }
    setDrillLoading(true);
    api.get(`/outbreak/province/${encodeURIComponent(selectedProvince)}?syndrome=${syndrome}`)
      .then((r) => setDrilldown(r.data))
      .finally(() => setDrillLoading(false));
  }, [selectedProvince, syndrome]);

  const outbreaks = summary.filter((s) => s.signal === "outbreak");
  const watch = summary.filter((s) => s.signal === "watch");

  // Build heat map from current syndrome's data
  const HEAT = {};
  summary.filter((s) => s.syndrome === syndrome).forEach((s) => {
    HEAT[s.province] = s.delta_pct >= 80 ? 4 : s.delta_pct >= 40 ? 3 : s.delta_pct >= 15 ? 2 : s.delta_pct > 0 ? 1 : 0;
  });

  // Province series for chart
  const byProvince = {};
  series.forEach((s) => {
    byProvince[s.province] = byProvince[s.province] || [];
    byProvince[s.province].push(s);
  });
  Object.values(byProvince).forEach((arr) => arr.sort((a, b) => a.week_index - b.week_index));
  const maxCount = Math.max(1, ...series.map((s) => s.count));

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ Outbreak Surveillance</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Syndromic signals · 12-week window</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Click any province on the map to drill into facility-level case counts. Auto-flags ≥40% delta as outbreak; ≥15% as watch.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard testId="ob-kpi-outbreak" label="Active outbreaks" value={outbreaks.length} sub="Δ ≥ 40%" />
        <KpiCard testId="ob-kpi-watch" label="Watch signals" value={watch.length} sub="Δ ≥ 15%" />
        <KpiCard testId="ob-kpi-syndromes" label="Syndromes tracked" value={SYNDROMES.length} sub="WHO-aligned" />
        <KpiCard testId="ob-kpi-provinces" label="Provinces" value={9} sub="all reporting" />
      </div>

      {/* Syndrome selector */}
      <div className="flex flex-wrap gap-2">
        {SYNDROMES.map((s) => (
          <button key={s} onClick={() => setSyndrome(s)} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${syndrome === s ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"}`} data-testid={`syndrome-${s}`}>{SYNDROME_LABEL[s]}</button>
        ))}
      </div>

      {/* Map + drill-down split */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7 frame p-6">
          <SectionTitle eyebrow={`§ ${SYNDROME_LABEL[syndrome]}`} title="Click a province to drill in" right={selectedProvince ? <button onClick={() => setSelectedProvince(null)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline flex items-center gap-1" data-testid="clear-drill-btn"><ArrowLeft size={11} /> Clear</button> : null} />
          <div className="aspect-[5/4]">
            <SAMapReal
              heat={HEAT}
              facilities={facilities}
              selectedProvince={selectedProvince}
              onSelect={(p) => setSelectedProvince(p.name)}
              testId="outbreak-sa-map"
            />
          </div>
        </div>

        <div className="col-span-12 lg:col-span-5 frame p-6">
          {!selectedProvince && (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <MapPin size={28} className="text-[color:var(--muted)] mb-3" />
              <div className="eyebrow mb-2">No province selected</div>
              <div className="text-sm text-[color:var(--ink-2)] max-w-xs">Click a province on the map to see facility-level case counts and weekly trend.</div>
            </div>
          )}
          {selectedProvince && drillLoading && <div className="text-sm text-[color:var(--muted)]">Loading drill-down…</div>}
          {drilldown && (
            <div data-testid="drilldown-panel">
              <div className="eyebrow mb-2">§ Drill-down · {SYNDROME_LABEL[syndrome]}</div>
              <div className="font-display text-2xl font-semibold mb-1">{drilldown.province}</div>
              <div className="text-xs text-[color:var(--muted)] mb-4">{drilldown.facility_count} facilities reporting · 12-week series</div>

              {/* Weekly chart */}
              <div className="mb-4">
                <div className="eyebrow mb-2">Weekly counts (province total)</div>
                <div className="flex items-end gap-1 h-16 bg-[color:var(--bg-grid)] px-2">
                  {drilldown.weekly.map((w) => {
                    const max = Math.max(1, ...drilldown.weekly.map((x) => x.count));
                    return (
                      <div key={w.week_index} className="flex-1 bg-[color:var(--accent)] relative" style={{ height: `${(w.count / max) * 90}%` }} title={`Wk ${w.week_index + 1}: ${w.count}`}>
                        <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-[8px] mono text-[color:var(--muted)]">{w.week_index + 1 === 12 ? "now" : ""}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="text-[10px] mono text-[color:var(--muted)] mt-1">12 weeks ago → now</div>
              </div>

              {/* Facility breakdown */}
              <div>
                <div className="eyebrow mb-2">Facility breakdown</div>
                {drilldown.facility_breakdown.length === 0 && <div className="text-sm text-[color:var(--muted)]">No facilities reporting in this province.</div>}
                <div className="space-y-2">
                  {drilldown.facility_breakdown.map((f) => (
                    <div key={f.facility_id} className="cell-border p-3" data-testid={`drill-fac-${f.facility_id}`}>
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium wrap-anywhere">{f.facility_name}</div>
                          <div className="text-[10px] mono text-[color:var(--muted)]">{f.facility_type.replace("_", " ")}</div>
                        </div>
                        <StatusPill status={f.signal === "outbreak" ? "critical" : f.signal === "watch" ? "urgent" : "routine"}>{f.signal}</StatusPill>
                      </div>
                      <div className="flex items-center justify-between text-[11px] mono">
                        <span className="text-[color:var(--muted)]">Recent {f.recent} · Prior {f.prior}</span>
                        <span className={f.delta_pct >= 40 ? "text-[color:var(--critical)] font-semibold" : f.delta_pct >= 15 ? "text-[color:var(--accent-2)] font-semibold" : "text-[color:var(--accent)]"}>{f.delta_pct >= 0 ? "+" : ""}{f.delta_pct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Province series chart */}
      <div className="frame p-6">
        <SectionTitle eyebrow={`§ ${SYNDROME_LABEL[syndrome]}`} title="Weekly counts by province" />
        <div className="space-y-3">
          {Object.entries(byProvince).map(([prov, arr]) => {
            const recent = arr.slice(-4).reduce((a, b) => a + b.count, 0);
            const prior = arr.slice(-8, -4).reduce((a, b) => a + b.count, 0);
            const delta = prior ? Math.round((recent - prior) / prior * 100) : 0;
            const signal = delta >= 40 ? "outbreak" : delta >= 15 ? "urgent" : "routine";
            return (
              <button key={prov} onClick={() => setSelectedProvince(prov)} className="grid grid-cols-12 gap-3 items-center w-full text-left hover:bg-[color:var(--bg-grid)]/30 px-2 py-1" data-testid={`series-${prov}`}>
                <div className="col-span-3 text-sm font-medium">{prov}</div>
                <div className="col-span-7 flex items-end gap-1 h-10">
                  {arr.map((w) => (
                    <div key={w.week_index} className="flex-1 bg-[color:var(--bg-grid)] relative">
                      <div className={`absolute bottom-0 left-0 right-0 ${signal === "outbreak" ? "bg-[color:var(--critical)]" : signal === "urgent" ? "bg-[color:var(--accent-2)]" : "bg-[color:var(--accent)]"}`} style={{ height: `${(w.count / maxCount) * 100}%` }} title={`Wk ${w.week_index + 1}: ${w.count}`} />
                    </div>
                  ))}
                </div>
                <div className="col-span-2 flex items-center justify-end gap-2">
                  <span className={`mono text-xs ${delta >= 40 ? 'text-[color:var(--critical)]' : delta >= 15 ? 'text-[color:var(--accent-2)]' : 'text-[color:var(--muted)]'}`}>{delta > 0 ? '+' : ''}{delta}%</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active signals */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Active signals" title="All outbreaks + watch (cross-syndrome)" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">Syndrome</th>
                <th className="pb-3 pr-4">Province</th>
                <th className="pb-3 pr-4">Recent 4w</th>
                <th className="pb-3 pr-4">Prior 4w</th>
                <th className="pb-3 pr-4">Δ</th>
                <th className="pb-3">Signal</th>
              </tr>
            </thead>
            <tbody>
              {summary.filter((s) => s.signal !== "normal").map((s, i) => (
                <tr key={i} className="border-t cursor-pointer hover:bg-[color:var(--bg-grid)]/30" style={{ borderColor: "var(--line)" }} onClick={() => { setSyndrome(s.syndrome); setSelectedProvince(s.province); }} data-testid={`signal-row-${i}`}>
                  <td className="py-3 pr-4">{SYNDROME_LABEL[s.syndrome]}</td>
                  <td className="py-3 pr-4">{s.province}</td>
                  <td className="py-3 pr-4 mono">{s.recent}</td>
                  <td className="py-3 pr-4 mono">{s.prior}</td>
                  <td className={`py-3 pr-4 mono font-semibold ${s.delta_pct >= 40 ? 'text-[color:var(--critical)]' : 'text-[color:var(--accent-2)]'}`}>+{s.delta_pct}%</td>
                  <td className="py-3"><StatusPill status={s.signal === "outbreak" ? "critical" : "urgent"}>{s.signal}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
