import React, { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { KpiCard, SectionTitle, StatusPill } from "@/components/Primitives";
import { SAMapReal } from "@/components/SAMapReal";
import MinisterialBrief from "@/components/MinisterialBrief";
import { BrainCircuit, TrendingUp, AlertTriangle, Sparkles, X, ArrowRight, MapPin, ChevronRight, ChevronLeft, Filter, Building2, Maximize2, Minimize2 } from "lucide-react";
import { Link } from "react-router-dom";

const PRESSURE_RANK = { normal: 1, watch: 2, elevated: 3, critical: 4 };
const PRESSURE_LEVELS = [
  { level: "critical", label: "Critical", color: "var(--critical)" },
  { level: "elevated", label: "Elevated", color: "var(--accent-2)" },
  { level: "watch", label: "Watch", color: "#D8B871" },
  { level: "normal", label: "Normal", color: "#E8DFB7" },
];

const pressureLevel = (pct) => (pct >= 90 ? "critical" : pct >= 80 ? "elevated" : pct >= 70 ? "watch" : "normal");
const isPressureLevel = (level) => level === "critical" || level === "elevated";
const slug = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const barClass = (level) => (level === "critical" ? "bar-critical" : level === "elevated" || level === "watch" ? "bar-warn" : "bar-accent");
const pillStatus = (level) => ({ critical: "critical", elevated: "urgent", watch: "warn", normal: "routine" }[level] || "neutral");

const heatFromKpi = (kpi) => {
  const heat = {};
  Object.entries(kpi?.province_load || {}).forEach(([province, value]) => {
    if (value.pressure_level) {
      heat[province] = PRESSURE_RANK[value.pressure_level] || 1;
      return;
    }
    const ratio = value.capacity ? value.occupied / value.capacity : 0;
    heat[province] = ratio >= 0.9 ? 4 : ratio >= 0.8 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.5 ? 1 : 0;
  });
  return heat;
};

const pressureStatsFromKpi = (kpi) => {
  const stats = {};
  Object.entries(kpi?.province_load || {}).forEach(([province, value]) => {
    const pct = value.pressure_pct ?? (value.capacity ? Math.round((value.occupied / value.capacity) * 100) : 0);
    stats[province] = {
      pct,
      level: value.pressure_level || pressureLevel(pct),
      facilities: value.facilities ?? 0,
      towns: value.towns ?? 0,
    };
  });
  return stats;
};

const PressurePill = ({ level }) => (
  <StatusPill status={pillStatus(level)} testId={`pressure-pill-${level}`}>
    {PRESSURE_LEVELS.find((p) => p.level === level)?.label || "Normal"}
  </StatusPill>
);

const MiniMetric = ({ label, value, sub, testId }) => (
  <div className="cell-border p-3" data-testid={testId}>
    <div className="eyebrow mb-2">{label}</div>
    <div className="kpi-num text-2xl">{value}</div>
    {sub && <div className="text-[10px] mono text-[color:var(--muted)] mt-1">{sub}</div>}
  </div>
);

const AlertChip = ({ children }) => (
  <span className="px-1.5 py-0.5 border border-[color:var(--line)] text-[9px] mono uppercase tracking-wider text-[color:var(--critical)]">
    {children}
  </span>
);

const PressureFacilityRow = ({ f, onOpen, selected = false, testId }) => {
  const occ = f.pressure_pct ?? f.occupancy_pct ?? 0;
  const level = f.pressure_level || pressureLevel(occ);
  const icu = f.icu_pct ?? (f.icu_total ? Math.round((f.icu_occupied / f.icu_total) * 100) : 0);
  return (
    <button
      type="button"
      className={`w-full cell-border p-3 text-left transition-colors hover:bg-[color:var(--bg-grid)] ${selected ? "border-[color:var(--accent)]" : ""}`}
      onClick={() => onOpen(f)}
      data-testid={testId}
    >
      <div className="flex justify-between items-start gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight wrap-anywhere">{f.name}</div>
          <div className="text-[10px] mono text-[color:var(--muted)] mt-1">{String(f.type || "").replace("_", " ")} · {f.city}</div>
        </div>
        <PressurePill level={level} />
      </div>
      <div className="space-y-1.5 text-[11px]">
        {f.capacity_beds > 0 && (
          <div className="flex items-center gap-2">
            <span className="w-8 eyebrow text-[9px]">Beds</span>
            <div className="flex-1 h-1.5 bg-[color:var(--bg-grid)]">
              <div className={`bar ${barClass(level)}`} style={{ width: `${Math.min(occ, 100)}%` }} />
            </div>
            <span className="mono w-9 text-right">{occ}%</span>
          </div>
        )}
        {f.icu_total > 0 && (
          <div className="flex items-center gap-2">
            <span className="w-8 eyebrow text-[9px]">ICU</span>
            <div className="flex-1 h-1.5 bg-[color:var(--bg-grid)]">
              <div className={`bar ${barClass(icu >= 90 ? "critical" : icu >= 75 ? "elevated" : "normal")}`} style={{ width: `${Math.min(icu, 100)}%` }} />
            </div>
            <span className="mono w-9 text-right">{icu}%</span>
          </div>
        )}
        <div className="flex justify-between gap-2 text-[10px] mono text-[color:var(--muted)]">
          <span>{f.er_queue ?? 0} in ER queue</span>
          <span>{f.active_referrals ?? 0} active referrals</span>
        </div>
      </div>
      {f.alerts?.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {f.alerts.map((a) => <AlertChip key={a}>{a}</AlertChip>)}
        </div>
      )}
    </button>
  );
};

const ActiveSignalCarousel = ({ insights }) => {
  const [index, setIndex] = useState(0);
  const count = insights.length;
  if (!count) {
    return (
      <div className="frame p-6" data-testid="active-signals-carousel">
        <SectionTitle eyebrow="§ AI Operations" title="Active signals" />
        <div className="text-sm text-[color:var(--muted)]">No active signals in the current data.</div>
      </div>
    );
  }

  const safeIndex = index % count;
  const active = insights[safeIndex];
  const go = (delta) => setIndex((i) => (i + delta + count) % count);

  return (
    <div className="frame p-6" data-testid="active-signals-carousel">
      <SectionTitle
        eyebrow="§ AI Operations"
        title="Active signals"
        right={
          <div className="flex items-center gap-2">
            <button className="btn-outline px-2" onClick={() => go(-1)} aria-label="Previous signal" data-testid="signal-prev"><ChevronLeft size={13} /></button>
            <span className="text-[10px] mono text-[color:var(--muted)]">{String(safeIndex + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}</span>
            <button className="btn-outline px-2" onClick={() => go(1)} aria-label="Next signal" data-testid="signal-next"><ChevronRight size={13} /></button>
          </div>
        }
      />
      <div className="grid grid-cols-12 gap-4 items-stretch">
        <div className="col-span-12 lg:col-span-7 cell-border p-5 rise" data-testid={`signal-slide-${safeIndex}`}>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <StatusPill status={active.severity}>{active.severity}</StatusPill>
              <span className="eyebrow">{active.type}</span>
            </div>
            <span className="text-[10px] mono text-[color:var(--muted)]">{active.region}</span>
          </div>
          <div className="font-display text-xl md:text-2xl font-semibold leading-snug wrap-anywhere">{active.title}</div>
          <div className="text-sm text-[color:var(--ink-2)] mt-3 leading-relaxed">{active.body}</div>
          <Link to="/app/insights" className="mt-4 inline-flex items-center gap-1 text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline" data-testid="signal-open-insights">
            Open AI operations <ArrowRight size={11} />
          </Link>
        </div>
        <div className="col-span-12 lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2" data-testid="signal-slides">
          {insights.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`w-full text-left cell-border p-3 transition-colors hover:bg-[color:var(--bg-grid)] ${i === safeIndex ? "border-[color:var(--accent)] bg-[color:var(--bg-grid)]" : ""}`}
              onClick={() => setIndex(i)}
              data-testid={`signal-thumb-${i}`}
            >
              <div className="flex items-center justify-between gap-2">
                <StatusPill status={s.severity}>{s.severity}</StatusPill>
                <span className="text-[10px] mono text-[color:var(--muted)]">{s.region}</span>
              </div>
              <div className="text-xs font-medium mt-2 leading-snug wrap-anywhere">{s.title}</div>
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-center gap-1.5 mt-4" data-testid="signal-dots">
        {insights.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Show signal ${i + 1}`}
            className={`h-1.5 w-6 transition-colors ${i === safeIndex ? "bg-[color:var(--accent)]" : "bg-[color:var(--bg-grid)] hover:bg-[color:var(--muted)]"}`}
            onClick={() => setIndex(i)}
            data-testid={`signal-dot-${i}`}
          />
        ))}
      </div>
    </div>
  );
};

export default function NationalDashboard() {
  const [kpi, setKpi] = useState(null);
  const [insights, setInsights] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [interop, setInterop] = useState([]);
  const [summary, setSummary] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [selectedProvince, setSelectedProvince] = useState(null);
  const [provinceKpi, setProvinceKpi] = useState(null);
  const [provinceLoading, setProvinceLoading] = useState(false);
  const [selectedCity, setSelectedCity] = useState(null);
  const [cityKpi, setCityKpi] = useState(null);
  const [cityLoading, setCityLoading] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState(null);
  const [facilityKpi, setFacilityKpi] = useState(null);
  const [facilityLoading, setFacilityLoading] = useState(false);
  const [highlightOnly, setHighlightOnly] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const mapFrameRef = useRef(null);

  useEffect(() => {
    const syncFullscreen = () => setMapExpanded(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (!mapExpanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setMapExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [mapExpanded]);

  useEffect(() => {
    api.get("/kpis/national").then((r) => setKpi(r.data));
    api.get("/insights").then((r) => setInsights(r.data));
    api.get("/facilities").then((r) => setFacilities(r.data));
    api.get("/interop/log").then((r) => setInterop(r.data));
  }, []);

  useEffect(() => {
    setSelectedCity(null);
    setCityKpi(null);
    setSelectedFacility(null);
    setFacilityKpi(null);
    if (!selectedProvince) { setProvinceKpi(null); return; }
    let active = true;
    setProvinceLoading(true);
    api.get(`/kpis/province/${encodeURIComponent(selectedProvince)}`)
      .then((r) => { if (active) setProvinceKpi(r.data); })
      .finally(() => { if (active) setProvinceLoading(false); });
    return () => { active = false; };
  }, [selectedProvince]);

  useEffect(() => {
    setSelectedFacility(null);
    setFacilityKpi(null);
    if (!selectedProvince || !selectedCity) { setCityKpi(null); return; }
    let active = true;
    setCityLoading(true);
    api.get(`/kpis/province/${encodeURIComponent(selectedProvince)}/town/${encodeURIComponent(selectedCity)}`)
      .then((r) => { if (active) setCityKpi(r.data); })
      .finally(() => { if (active) setCityLoading(false); });
    return () => { active = false; };
  }, [selectedProvince, selectedCity]);

  useEffect(() => {
    if (!selectedFacility) { setFacilityKpi(null); return; }
    let active = true;
    setFacilityLoading(true);
    api.get(`/kpis/facility/${encodeURIComponent(selectedFacility)}`)
      .then((r) => { if (active) setFacilityKpi(r.data); })
      .finally(() => { if (active) setFacilityLoading(false); });
    return () => { active = false; };
  }, [selectedFacility]);

  const runSummary = async () => {
    setSummaryLoading(true);
    try {
      const r = await api.post("/ai/insight-summary");
      setSummary(r.data.summary);
    } finally {
      setSummaryLoading(false);
    }
  };

  const pressureRows = kpi ? Object.entries(kpi.province_load || {}).map(([province, value]) => {
    const pct = value.pressure_pct ?? (value.capacity ? Math.round((value.occupied / value.capacity) * 100) : 0);
    return {
      province,
      pressure_pct: pct,
      pressure_level: value.pressure_level || pressureLevel(pct),
      facility_count: value.facilities ?? 0,
      town_count: value.towns ?? 0,
    };
  }).sort((a, b) => b.pressure_pct - a.pressure_pct || a.province.localeCompare(b.province)) : [];

  const pressureStats = pressureStatsFromKpi(kpi);
  const highlightedProvinces = pressureRows.filter((r) => isPressureLevel(r.pressure_level)).map((r) => r.province);
  const visiblePressureRows = (highlightOnly ? pressureRows.filter((r) => isPressureLevel(r.pressure_level)) : pressureRows).slice(0, 5);
  const byPressure = (f) => !highlightOnly || isPressureLevel(f.pressure_level || pressureLevel(f.pressure_pct ?? f.occupancy_pct ?? 0));
  const visibleTowns = (provinceKpi?.towns || []).filter(byPressure);
  const visibleProvinceFacilities = (provinceKpi?.facilities || []).filter(byPressure);
  const visibleCityFacilities = (cityKpi?.facilities || []).filter(byPressure);
  const highlightFacilities = (selectedCity && cityKpi ? visibleCityFacilities : visibleProvinceFacilities).map((f) => f.id);

  const selectProvince = (province) => {
    setSelectedProvince(province);
    setSelectedCity(null);
    setCityKpi(null);
    setSelectedFacility(null);
    setFacilityKpi(null);
  };
  const selectTown = (city) => {
    setSelectedCity(city);
    setSelectedFacility(null);
    setFacilityKpi(null);
  };
  const openFacility = (f) => {
    if (!selectedCity && f.city) setSelectedCity(f.city);
    setSelectedFacility(f.id);
  };
  const toggleMapFullscreen = () => {
    if (document.fullscreenElement || mapExpanded) {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      setMapExpanded(false);
      return;
    }
    setMapExpanded(true);
    if (document.fullscreenEnabled && mapFrameRef.current?.requestFullscreen) {
      mapFrameRef.current.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ National Dashboard · Live</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">The Republic, in real time.</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">National view of connected facilities, active referrals and patient flow across all provinces.</p>
        </div>
        <button className="btn-outline" onClick={runSummary} disabled={summaryLoading} data-testid="run-summary-btn">
          <Sparkles size={14} /> {summaryLoading ? "Briefing…" : "AI Executive Brief"}
        </button>
      </div>

      {summary && (
        <div className="frame-ink p-6 rise" data-testid="ai-summary-card">
          <div className="eyebrow text-[#9EA89B] mb-3 flex items-center gap-2"><BrainCircuit size={12} /> AI Executive Brief · {new Date().toLocaleDateString('en-ZA')}</div>
          <div className="text-[#F5F4EE] whitespace-pre-line text-base leading-relaxed font-display">{summary}</div>
        </div>
      )}

      {/* Ministerial Brief (PDF export) */}
      <MinisterialBrief />

      {/* KPI strip */}
      {kpi && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard testId="kpi-patients" label="Patients in System" value={kpi.patients_in_system.toLocaleString()} sub="registered records" />
          <KpiCard testId="kpi-facilities" label="Facilities Connected" value={kpi.facilities_connected.toLocaleString()} sub="network members" />
          <KpiCard testId="kpi-referrals" label="Active Referrals" value={kpi.active_referrals.toLocaleString()} sub="in progress" />
          <KpiCard testId="kpi-wait" label="Acceptance Time" value={`${kpi.avg_acceptance_hours}h`} sub="created → accepted" />
          <KpiCard testId="kpi-uptime" label="Exchange Success" value={`${kpi.interop_success_pct}%`} sub="FHIR exchange log" />
        </div>
      )}

      {/* Active signals carousel */}
      <ActiveSignalCarousel insights={insights} />

      {/* Wide pressure index with full-screen map */}
      <section
        ref={mapFrameRef}
        className={`frame p-6 ${mapExpanded ? "fixed inset-0 z-50 overflow-auto bg-[color:var(--bg)]" : ""}`}
        style={mapExpanded ? { margin: 0, width: "100vw", height: "100vh" } : undefined}
        data-testid="pressure-index-frame"
      >
        <SectionTitle
          eyebrow="§ Operational heat"
          title="Provincial pressure index"
          right={
            <div className="flex items-center gap-2 flex-wrap">
              <button className="btn-outline" onClick={toggleMapFullscreen} data-testid="map-fullscreen-btn" aria-pressed={mapExpanded}>
                {mapExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {mapExpanded ? "Exit full screen" : "Full screen"}
              </button>
              <button
                className={`btn-outline ${highlightOnly ? "bg-[color:var(--ink)] text-[color:var(--surface)]" : ""}`}
                onClick={() => setHighlightOnly((v) => !v)}
                data-testid="pressure-highlight-toggle"
                aria-pressed={highlightOnly}
              >
                <Filter size={13} /> {highlightOnly ? "Showing pressure" : "Highlight pressure"}
              </button>
            </div>
          }
        />
        <div className="grid grid-cols-12 gap-4 items-start">
          <div className={`col-span-12 ${mapExpanded ? "h-[calc(100vh-150px)]" : "md:col-span-8 aspect-[16/9]"}`}>
            <SAMapReal
              heat={heatFromKpi(kpi)}
              pressureStats={pressureStats}
              expanded={mapExpanded}
              facilities={facilities}
              selectedProvince={selectedProvince}
              onSelect={(p) => selectProvince(p.name)}
              highlightProvinces={highlightOnly ? highlightedProvinces : null}
              highlightFacilities={highlightFacilities}
              showPriorityLabels
              testId="national-sa-map"
            />
          </div>
          <div className={mapExpanded ? "col-span-12 grid grid-cols-1 md:grid-cols-3 gap-4" : "col-span-12 md:col-span-4 space-y-2"}>
            <div className="eyebrow mb-2">Heat scale · {pressureRows.length} provinces reporting</div>
            {PRESSURE_LEVELS.map((p) => (
              <div key={p.level} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2">
                  <span style={{ background: p.color, width: 14, height: 10, display: "inline-block", border: "1px solid var(--ink)" }} />
                  {p.label}
                </span>
                <span className="mono text-[color:var(--muted)]">{pressureRows.filter((r) => r.pressure_level === p.level).length}</span>
              </div>
            ))}
            <div className="ruler my-3" />
            <div className="flex items-end justify-between mb-2">
              <div className="eyebrow">Province drill-through</div>
              <span className="text-[9px] mono uppercase tracking-wider text-[color:var(--muted)]">click a province</span>
            </div>
            <div className="space-y-1.5 text-xs mono">
              {visiblePressureRows.map((r) => (
                <button
                  key={r.province}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 -mx-2 text-left hover:bg-[color:var(--bg-grid)] ${selectedProvince === r.province ? "bg-[color:var(--bg-grid)]" : ""}`}
                  onClick={() => selectProvince(r.province)}
                  data-testid={`pressure-province-${slug(r.province)}`}
                >
                  <span className="wrap-anywhere">{r.province}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <PressurePill level={r.pressure_level} />
                    <span className="text-[color:var(--accent)]">{r.pressure_pct}%</span>
                  </span>
                </button>
              ))}
              {visiblePressureRows.length === 0 && (
                <div className="text-[11px] mono text-[color:var(--muted)] leading-relaxed">No critical or elevated provinces in the current data.</div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Province drill-down panel */}
      {selectedProvince && (
        <div className="frame p-6 rise" data-testid="province-drilldown">
          <div className="flex items-start justify-between flex-wrap gap-3 mb-6">
            <div className="min-w-0">
              <div className="eyebrow flex flex-wrap items-center gap-2 mb-3" data-testid="province-breadcrumb">
                <button className="hover:text-[color:var(--accent)]" onClick={() => setSelectedProvince(null)}>National</button>
                <ChevronRight size={10} />
                <span>{selectedProvince}</span>
                {selectedCity && (
                  <><ChevronRight size={10} /><span className="text-[color:var(--accent)]">{selectedCity}</span></>
                )}
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-tight">{selectedProvince}</h2>
                {provinceKpi && <PressurePill level={provinceKpi.pressure_level || pressureLevel(provinceKpi.occupancy_pct)} />}
              </div>
              {provinceKpi && (
                <p className="text-xs text-[color:var(--muted)] mt-2 mono">
                  {provinceKpi.facility_count} facilities · {provinceKpi.town_count ?? provinceKpi.towns?.length ?? 0} towns · {provinceKpi.active_referrals} active referrals · {provinceKpi.er_queue} in ER queues
                </p>
              )}
            </div>
            <button onClick={() => setSelectedProvince(null)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="close-province-drill">
              <X size={12} /> Close
            </button>
          </div>

          {provinceLoading && <div className="text-sm text-[color:var(--muted)]">Loading drill-down…</div>}

          {provinceKpi && provinceKpi.facility_count > 0 && (
            <>
              {/* Province KPI strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
                <KpiCard testId="prov-kpi-beds" label="Bed occupancy" value={`${provinceKpi.occupancy_pct}%`} sub={`${provinceKpi.occupied_beds.toLocaleString()} / ${provinceKpi.total_beds.toLocaleString()}`} />
                <KpiCard testId="prov-kpi-icu" label="ICU occupancy" value={`${provinceKpi.icu_pct}%`} sub={`${provinceKpi.icu_occupied} / ${provinceKpi.icu_total}`} />
                <KpiCard testId="prov-kpi-er" label="ER queue" value={provinceKpi.er_queue} sub="waiting" />
                <KpiCard testId="prov-kpi-refs" label="Active referrals" value={provinceKpi.active_referrals} sub="in flow" />
                <KpiCard testId="prov-kpi-stock" label="Stock-out alerts" value={provinceKpi.low_stock_alerts.length} sub="<25% level" />
              </div>

              {/* Town/city drill-through */}
              <div className="mb-6">
                <div className="flex items-end justify-between flex-wrap gap-2 mb-3">
                  <div>
                    <div className="eyebrow">Towns / cities · click to drill through</div>
                    <div className="text-[10px] mono text-[color:var(--muted)] mt-1">Second level of the pressure index</div>
                  </div>
                  <span className="text-[10px] mono text-[color:var(--muted)]">{visibleTowns.length} of {provinceKpi.towns?.length ?? 0} shown</span>
                </div>
                {visibleTowns.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="town-pressure-list">
                    {visibleTowns.map((t) => {
                      const level = t.pressure_level || pressureLevel(t.pressure_pct || 0);
                      return (
                        <button
                          key={t.city}
                          type="button"
                          className={`cell-border p-4 text-left transition-colors hover:bg-[color:var(--bg-grid)] ${selectedCity === t.city ? "border-[color:var(--accent)]" : ""}`}
                          onClick={() => selectTown(t.city)}
                          data-testid={`pressure-town-${slug(t.city)}`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold leading-tight wrap-anywhere flex items-center gap-1"><MapPin size={12} className="shrink-0" /> {t.city}</div>
                              <div className="text-[10px] mono text-[color:var(--muted)] mt-1">{t.facility_count} facilities · {t.active_referrals} active referrals</div>
                            </div>
                            <PressurePill level={level} />
                          </div>
                          <div className="h-1.5 bg-[color:var(--bg-grid)]">
                            <div className={`bar ${barClass(level)}`} style={{ width: `${Math.min(t.pressure_pct || 0, 100)}%` }} />
                          </div>
                          <div className="flex justify-between gap-2 text-[10px] mono text-[color:var(--muted)] mt-2">
                            <span>{t.occupancy_pct}% beds</span>
                            <span>{t.er_queue} ER queue</span>
                          </div>
                          {t.alerts?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {t.alerts.map((a) => <AlertChip key={a}>{a}</AlertChip>)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="cell-border p-4 text-xs text-[color:var(--muted)]" data-testid="town-pressure-empty">No towns match the current highlight.</div>
                )}
              </div>

              {/* Town drill-down panel */}
              {selectedCity && (
                <div className="cell-border p-5 mb-6" data-testid="city-drilldown">
                  <div className="flex items-start justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                      <div className="eyebrow mb-2">§ Town drill-down</div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="font-display text-2xl font-semibold tracking-tight">{selectedCity}</h3>
                        {cityKpi && <PressurePill level={cityKpi.pressure_level || pressureLevel(cityKpi.occupancy_pct)} />}
                      </div>
                      {cityKpi && (
                        <p className="text-xs text-[color:var(--muted)] mt-2 mono">
                          {cityKpi.facility_count} facilities · {cityKpi.active_referrals} active referrals · {cityKpi.er_queue} in ER queues
                        </p>
                      )}
                    </div>
                    <button onClick={() => { setSelectedCity(null); setSelectedFacility(null); }} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="close-city-drill">
                      <X size={12} /> Back to {selectedProvince}
                    </button>
                  </div>
                  {cityLoading && <div className="text-sm text-[color:var(--muted)] mt-4">Loading town drill-down…</div>}
                  {cityKpi && cityKpi.facility_count > 0 && (
                    <>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                        <MiniMetric testId="city-kpi-beds" label="Bed occupancy" value={`${cityKpi.occupancy_pct}%`} sub={`${cityKpi.occupied_beds} / ${cityKpi.total_beds}`} />
                        <MiniMetric testId="city-kpi-icu" label="ICU occupancy" value={`${cityKpi.icu_pct}%`} sub={`${cityKpi.icu_occupied} / ${cityKpi.icu_total}`} />
                        <MiniMetric testId="city-kpi-er" label="ER queue" value={cityKpi.er_queue} sub="waiting" />
                        <MiniMetric testId="city-kpi-refs" label="Active referrals" value={cityKpi.active_referrals} sub="in flow" />
                      </div>
                      <div className="grid grid-cols-12 gap-4 mt-4">
                        <div className="col-span-12 lg:col-span-7">
                          <div className="eyebrow mb-3">Facilities in {selectedCity}</div>
                          <div className="space-y-2" data-testid="city-facility-list">
                            {visibleCityFacilities.map((f) => (
                              <PressureFacilityRow key={f.id} f={f} onOpen={openFacility} selected={selectedFacility === f.id} testId={`pressure-facility-${f.id}`} />
                            ))}
                            {visibleCityFacilities.length === 0 && (
                              <div className="cell-border p-4 text-xs text-[color:var(--muted)]">No facilities match the current highlight.</div>
                            )}
                          </div>
                        </div>
                        <div className="col-span-12 lg:col-span-5">
                          <div className="eyebrow mb-3">Highlighted signals</div>
                          <div className="space-y-2">
                            {[
                              ...visibleCityFacilities.flatMap((f) => (f.alerts || []).map((a) => ({ key: `${f.id}-${a}`, label: a, where: f.name }))),
                              ...cityKpi.low_stock_alerts.map((s) => ({ key: `stock-${s.id}`, label: `${s.level_percent}% ${s.medicine}`, where: s.facility_name })),
                            ].slice(0, 8).map((signal) => (
                              <div key={signal.key} className="cell-border p-3" data-testid={`city-signal-${slug(signal.key)}`}>
                                <div className="text-xs font-medium wrap-anywhere">{signal.label}</div>
                                <div className="text-[10px] mono text-[color:var(--muted)] mt-1 wrap-anywhere">{signal.where}</div>
                              </div>
                            ))}
                            {visibleCityFacilities.every((f) => !f.alerts?.length) && cityKpi.low_stock_alerts.length === 0 && (
                              <div className="cell-border p-4 text-xs text-[color:var(--muted)]">No critical signals in this town.</div>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                  {cityKpi && cityKpi.facility_count === 0 && (
                    <div className="text-sm text-[color:var(--muted)] mt-4">No facilities reporting in {selectedCity}.</div>
                  )}
                </div>
              )}

              {/* Facility drill-down panel */}
              {selectedFacility && (
                <div className="cell-border p-5 mb-6" data-testid="facility-drilldown">
                  <div className="flex items-start justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                      <div className="eyebrow mb-2">§ Facility drill-down</div>
                      <h3 className="font-display text-2xl font-semibold tracking-tight wrap-anywhere flex items-start gap-2">
                        <Building2 size={16} className="shrink-0 mt-1" />
                        {facilityKpi?.facility?.name || selectedFacility}
                      </h3>
                      {facilityKpi?.facility && (
                        <p className="text-xs text-[color:var(--muted)] mt-2 mono">{facilityKpi.facility.province} · {facilityKpi.facility.city} · {String(facilityKpi.facility.type || "").replace("_", " ")}</p>
                      )}
                    </div>
                    <button onClick={() => setSelectedFacility(null)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="close-facility-drill">
                      <X size={12} /> Close
                    </button>
                  </div>
                  {facilityLoading && <div className="text-sm text-[color:var(--muted)] mt-4">Loading facility drill-down…</div>}
                  {facilityKpi && (
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
                      <MiniMetric testId="facility-kpi-beds" label="Bed occupancy" value={`${facilityKpi.occupancy_pct}%`} sub={`${facilityKpi.facility.occupied_beds} / ${facilityKpi.facility.capacity_beds}`} />
                      <MiniMetric testId="facility-kpi-icu" label="ICU occupancy" value={`${facilityKpi.icu_occupancy_pct}%`} sub={`${facilityKpi.facility.icu_occupied} / ${facilityKpi.facility.icu_total}`} />
                      <MiniMetric testId="facility-kpi-in" label="Incoming referrals" value={facilityKpi.incoming_referrals} sub="active" />
                      <MiniMetric testId="facility-kpi-out" label="Outgoing referrals" value={facilityKpi.outgoing_referrals} sub="all time" />
                      <MiniMetric testId="facility-kpi-stock" label="Low stock items" value={facilityKpi.low_stock_items} sub="<25% level" />
                    </div>
                  )}
                </div>
              )}

              {/* Lower split: facilities + outbreak + stock */}
              <div className="grid grid-cols-12 gap-4">
                {/* Top facilities */}
                <div className="col-span-12 lg:col-span-5">
                  <div className="eyebrow mb-3">Facilities by pressure · click to inspect</div>
                  <div className="space-y-2" data-testid="province-facility-list">
                    {visibleProvinceFacilities.map((f) => (
                      <PressureFacilityRow key={f.id} f={f} onOpen={openFacility} selected={selectedFacility === f.id} testId={`pressure-facility-${f.id}`} />
                    ))}
                    {visibleProvinceFacilities.length === 0 && (
                      <div className="cell-border p-4 text-xs text-[color:var(--muted)]">No facilities match the current highlight.</div>
                    )}
                  </div>
                </div>

                {/* Outbreak signals */}
                <div className="col-span-12 lg:col-span-4">
                  <div className="eyebrow mb-3">Outbreak signals</div>
                  <div className="space-y-2">
                    {provinceKpi.outbreak_signals.map((s) => (
                      <div key={s.syndrome} className="cell-border p-3" data-testid={`prov-outbreak-${s.syndrome}`}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="text-sm font-medium capitalize">{s.syndrome.replace("_", " / ")}</div>
                          <StatusPill status={s.signal === "outbreak" ? "critical" : s.signal === "watch" ? "urgent" : "routine"}>{s.signal}</StatusPill>
                        </div>
                        <div className="flex justify-between text-[11px] mono text-[color:var(--muted)]">
                          <span>Recent {s.recent} · Prior {s.prior}</span>
                          <span className={s.delta_pct >= 40 ? "text-[color:var(--critical)] font-semibold" : s.delta_pct >= 15 ? "text-[color:var(--accent-2)] font-semibold" : ""}>{s.delta_pct >= 0 ? "+" : ""}{s.delta_pct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Link to="/app/outbreak" className="mt-3 inline-flex items-center gap-1 text-[11px] mono uppercase tracking-wider text-[color:var(--accent)] hover:underline" data-testid="prov-to-outbreak">
                    Open outbreak surveillance <ArrowRight size={11} />
                  </Link>
                </div>

                {/* Stock alerts */}
                <div className="col-span-12 lg:col-span-3">
                  <div className="eyebrow mb-3">Stock alerts</div>
                  {provinceKpi.low_stock_alerts.length === 0 ? (
                    <div className="text-xs text-[color:var(--muted)]">All medicines above 25% threshold.</div>
                  ) : (
                    <div className="space-y-2">
                      {provinceKpi.low_stock_alerts.map((s) => (
                        <div key={s.id} className="cell-border p-3" data-testid={`prov-stock-${s.id}`}>
                          <div className="text-sm font-medium wrap-anywhere">{s.medicine}</div>
                          <div className="text-[10px] mono text-[color:var(--muted)] wrap-anywhere mb-2">{s.facility_name}</div>
                          <div className="h-1.5 bg-[color:var(--bg-grid)]">
                            <div className={`bar ${s.level_percent < 10 ? 'bar-critical' : 'bar-warn'}`} style={{ width: `${s.level_percent}%` }} />
                          </div>
                          <div className="flex justify-between text-[10px] mono mt-1 text-[color:var(--muted)]">
                            <span>{s.level_percent}%</span>
                            <span>{s.days_to_stockout_forecast}d</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {provinceKpi && provinceKpi.facility_count === 0 && (
            <div className="text-sm text-[color:var(--muted)]">No facilities reporting in {selectedProvince}.</div>
          )}
        </div>
      )}

      {/* Interop strip */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Interoperability" title="Live data exchanges" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
                <th className="pb-3 pr-4">Time</th>
                <th className="pb-3 pr-4">Source System</th>
                <th className="pb-3 pr-4">FHIR Resource</th>
                <th className="pb-3 pr-4">Direction</th>
                <th className="pb-3 pr-4">Records</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {interop.slice(0, 8).map((row) => (
                <tr key={row.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-3 pr-4 mono text-xs text-[color:var(--muted)]">{new Date(row.at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="py-3 pr-4">{row.source_system}</td>
                  <td className="py-3 pr-4 mono text-xs">{row.resource_type}</td>
                  <td className="py-3 pr-4 text-xs uppercase tracking-wider mono">{row.direction}</td>
                  <td className="py-3 pr-4 mono">{row.records}</td>
                  <td className="py-3"><StatusPill status={row.status}>{row.status}</StatusPill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Facilities mini list */}
      <div className="frame p-6">
        <SectionTitle eyebrow="§ Facility network" title="Tertiary hospital load — live" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {facilities.filter((f) => f.type === "tertiary_hospital" || f.type === "district_hospital").map((f) => {
            const occ = f.capacity_beds ? Math.round((f.occupied_beds / f.capacity_beds) * 100) : 0;
            const icu = f.icu_total ? Math.round((f.icu_occupied / f.icu_total) * 100) : 0;
            return (
              <div key={f.id} className="cell-border p-4" data-testid={`facility-card-${f.id}`}>
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="font-display text-base font-semibold leading-tight">{f.name}</div>
                    <div className="eyebrow mt-1">{f.province} · {f.city}</div>
                  </div>
                  {occ > 90 ? <AlertTriangle size={14} className="text-[color:var(--critical)]" /> : <TrendingUp size={14} className="text-[color:var(--accent)]" />}
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="w-12 eyebrow">Beds</span>
                    <div className="flex-1 h-2 bg-[color:var(--bg-grid)]">
                      <div className={`bar ${occ > 90 ? 'bar-critical' : occ > 75 ? 'bar-warn' : 'bar-accent'}`} style={{ width: `${occ}%` }} />
                    </div>
                    <span className="mono w-10 text-right">{occ}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-12 eyebrow">ICU</span>
                    <div className="flex-1 h-2 bg-[color:var(--bg-grid)]">
                      <div className={`bar ${icu > 90 ? 'bar-critical' : icu > 75 ? 'bar-warn' : 'bar-accent'}`} style={{ width: `${icu}%` }} />
                    </div>
                    <span className="mono w-10 text-right">{icu}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-12 eyebrow">ER Q</span>
                    <span className="mono">{f.er_queue} in queue</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
