// Real geographic SA provinces map using d3-geo + simplified TopoJSON (~89KB).
import React, { useEffect, useState, useMemo } from "react";
import { geoIdentity, geoPath } from "d3-geo";

const CITY_MARKERS = [
  { name: "Johannesburg", lat: -26.2041, lng: 28.0473 },
  { name: "Pretoria", lat: -25.7479, lng: 28.2293 },
  { name: "Cape Town", lat: -33.9249, lng: 18.4241 },
  { name: "Durban", lat: -29.8587, lng: 31.0218 },
  { name: "Bloemfontein", lat: -29.0852, lng: 26.1596 },
  { name: "Polokwane", lat: -23.9045, lng: 29.4689 },
  { name: "Mbombela", lat: -25.4753, lng: 30.9700 },
  { name: "Kimberley", lat: -28.7282, lng: 24.7499 },
];

const LEVEL_META = {
  4: { label: "Critical", color: "#B0271A" },
  3: { label: "Elevated", color: "#C77E2F" },
  2: { label: "Watch", color: "#B99636" },
  1: { label: "Low", color: "#8FA793" },
  0: { label: "Normal", color: "#15564F" },
};

// Small neighbouring provinces need a leader line so their full-screen labels do not collide.
const LABEL_OFFSETS = {
  GT: { x: 0, y: 28 },
  MP: { x: 0, y: -22 },
};

export function SAMapReal({
  heat = {},
  pressureStats = {},
  expanded = false,
  onSelect,
  selectedProvince = null,
  showCities = true,
  facilities = [],
  highlightProvinces = null,
  highlightFacilities = [],
  showPriorityLabels = true,
  width = 900,
  height = 700,
  testId = "sa-map",
}) {
  const [geo, setGeo] = useState(null);

  useEffect(() => {
    fetch("/sa-provinces.geojson")
      .then((r) => r.json())
      .then(setGeo)
      .catch(() => setGeo(null));
  }, []);

  const projection = useMemo(() => {
    if (!geo) return null;
    return geoIdentity().reflectY(true).fitSize([width, height - 60], geo);
  }, [geo, width, height]);

  const path = useMemo(() => (projection ? geoPath(projection) : null), [projection]);

  if (!geo || !projection || !path) {
    return (
      <div className="w-full h-full flex items-center justify-center text-[color:var(--muted)] text-xs mono uppercase tracking-wider">
        Loading map...
      </div>
    );
  }

  const projectLatLng = ([lng, lat]) => projection([lng, lat]);

  const provinceLabel = (f) => {
    const name = f.properties.name;
    const stat = pressureStats[name] || {};
    const level = heat[name] ?? 0;
    const meta = LEVEL_META[level] || LEVEL_META[0];
    const pct = stat.pct ?? 0;
    const sites = stat.facilities ?? 0;
    const c = path.centroid(f);
    if (!c || isNaN(c[0])) return null;
    const offset = expanded ? (LABEL_OFFSETS[f.properties.code] || { x: 0, y: 0 }) : { x: 0, y: 0 };
    const labelX = c[0] + offset.x;
    const labelY = c[1] - (expanded ? 21 : 18) + offset.y;
    const nameText = name.toUpperCase();
    const boxWidth = Math.max(expanded ? 118 : 100, nameText.length * (expanded ? 7.4 : 7) + 22);
    const boxHeight = expanded ? 38 : 23;
    const valueText = `${pct}%${sites > 0 ? ` · ${sites} ${sites === 1 ? "site" : "sites"}` : ""}`;
    return (
      <g
        key={`stat-${f.properties.code}`}
        transform={`translate(${labelX}, ${labelY})`}
        pointerEvents="none"
        data-testid={`map-stat-label-${f.properties.code}`}
        data-level={level}
        data-value={pct}
      >
        {(offset.x || offset.y) && (
          <line
            x1={-offset.x}
            y1={21 - offset.y}
            x2={0}
            y2={offset.y >= 0 ? -boxHeight / 2 : boxHeight / 2}
            stroke={meta.color}
            strokeWidth="0.8"
            strokeDasharray="2 2"
          />
        )}
        <rect
          x={-boxWidth / 2}
          y={-boxHeight / 2}
          width={boxWidth}
          height={boxHeight}
          rx="1"
          fill="#0C1A20"
          fillOpacity="0.96"
          stroke={meta.color}
          strokeWidth={level >= 3 ? 1.3 : 0.9}
        />
        {expanded ? (
          <>
            <text x="0" y="-5" fontSize="9.5" fontFamily="IBM Plex Mono" fontWeight="700" letterSpacing="0.5" textAnchor="middle" fill="#F5F4EE">
              {nameText}
            </text>
            <text x="0" y="10" fontSize="12" fontFamily="IBM Plex Mono" fontWeight="700" textAnchor="middle" fill={meta.color}>
              {valueText}
            </text>
          </>
        ) : (
          <text x="0" y="3.5" fontSize="10" fontFamily="IBM Plex Mono" fontWeight="700" letterSpacing="0.4" textAnchor="middle" fill="#F5F4EE">
            {nameText} · {pct}%
          </text>
        )}
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full" data-testid={testId} preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="sa-bg-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8F6EF" />
          <stop offset="100%" stopColor="#EAE7DC" />
        </linearGradient>
        <pattern id="grid-sa-real" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#D8D3C4" strokeWidth="0.3" />
        </pattern>
        <filter id="sa-land-shadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0C1A20" floodOpacity="0.18" />
        </filter>
      </defs>
      <rect width={width} height={height} fill="url(#sa-bg-gradient)" />
      <rect width={width} height={height} fill="url(#grid-sa-real)" />
      <rect x="8" y="8" width={width - 16} height={height - 16} fill="none" stroke="#C2BCAA" strokeWidth="0.8" />
      {[
        [8, 8, 16, 0],
        [8, 8, 0, 16],
        [width - 8, 8, -16, 0],
        [width - 8, 8, 0, 16],
        [8, height - 8, 16, 0],
        [8, height - 8, 0, -16],
        [width - 8, height - 8, -16, 0],
        [width - 8, height - 8, 0, -16],
      ].map(([x, y, dx, dy], i) => (
        <line key={`tick-${i}`} x1={x} y1={y} x2={x + dx} y2={y + dy} stroke="#0C1A20" strokeWidth="1.2" />
      ))}

      {/* Land mass */}
      <g filter="url(#sa-land-shadow)">
        {geo.features.map((f) => {
          const name = f.properties.name;
          const lvl = heat[name] ?? 0;
          const cls = lvl >= 4 ? "heat-4" : lvl >= 3 ? "heat-3" : lvl >= 2 ? "heat-2" : lvl >= 1 ? "heat-1" : "";
          const selected = selectedProvince === name;
          const dimmed = Array.isArray(highlightProvinces) && !selected && !highlightProvinces.includes(name);
          return (
            <path
              key={f.properties.code}
              d={path(f)}
              className={`sa-province ${cls} ${dimmed ? "map-dimmed" : ""}`}
              style={selected ? { fill: "#15564F", stroke: "#0C1A20", strokeWidth: 1.4, opacity: 1 } : undefined}
              onClick={() => onSelect && onSelect({ id: f.properties.code, name })}
              data-testid={`map-province-${f.properties.code}`}
              data-pressure={lvl}
              data-highlighted={dimmed ? "false" : "true"}
            >
              <title>{name}</title>
            </path>
          );
        })}
      </g>

      {/* Selected province outline */}
      {selectedProvince && geo.features.filter((f) => f.properties.name === selectedProvince).map((f) => (
        <path
          key={`selected-${f.properties.code}`}
          d={path(f)}
          fill="none"
          stroke="#F5F4EE"
          strokeWidth="2.2"
          strokeDasharray="4 3"
          pointerEvents="none"
          data-testid="map-selected-outline"
        />
      ))}

      {/* Province codes at centroids; labelled provinces show a full name box instead */}
      {geo.features.map((f) => {
        const lvl = heat[f.properties.name] ?? 0;
        if (expanded || (showPriorityLabels && lvl >= 3)) return null;
        const c = path.centroid(f);
        if (!c || isNaN(c[0])) return null;
        return (
          <text
            key={`l-${f.properties.code}`}
            x={c[0]}
            y={c[1]}
            fontSize="11"
            fontFamily="IBM Plex Mono"
            fontWeight="600"
            letterSpacing="1"
            textAnchor="middle"
            fill="#0C1A20"
            pointerEvents="none"
          >
            {f.properties.code}
          </text>
        );
      })}

      {/* Facility markers */}
      {facilities.map((fac) => {
        const p = projectLatLng([fac.lng, fac.lat]);
        if (!p) return null;
        const isHospital = fac.type === "tertiary_hospital" || fac.type === "district_hospital";
        const highlighted = highlightFacilities.includes(fac.id);
        return (
          <g key={fac.id} pointerEvents="none" data-testid={`map-facility-${fac.id}`} data-highlighted={highlighted ? "true" : "false"}>
            {highlighted && (
              <>
                <circle cx={p[0]} cy={p[1]} r={isHospital ? 11 : 9} fill="none" stroke="#F5F4EE" strokeWidth="2" opacity="0.7" />
                <circle cx={p[0]} cy={p[1]} r={isHospital ? 8 : 6} fill="none" stroke="#0C1A20" strokeWidth="1" opacity="0.55" />
              </>
            )}
            <circle
              cx={p[0]}
              cy={p[1]}
              r={highlighted ? 5 : isHospital ? 4 : 2.5}
              fill={isHospital ? "#B0271A" : "#15564F"}
              stroke={highlighted ? "#F5F4EE" : "#0C1A20"}
              strokeWidth={highlighted ? 1.1 : 0.4}
            />
            {isHospital && !highlighted && (
              <path d={`M ${p[0] - 2} ${p[1]} L ${p[0] + 2} ${p[1]} M ${p[0]} ${p[1] - 2} L ${p[0]} ${p[1] + 2}`} stroke="#F5F4EE" strokeWidth="0.7" />
            )}
          </g>
        );
      })}

      {/* Cities */}
      {showCities && CITY_MARKERS.map((c) => {
        const p = projectLatLng([c.lng, c.lat]);
        if (!p) return null;
        return (
          <g key={c.name} pointerEvents="none">
            <circle cx={p[0]} cy={p[1]} r="3.4" fill="#F5F4EE" stroke="#0C1A20" strokeWidth="0.8" />
            <circle cx={p[0]} cy={p[1]} r="1.6" fill="#0C1A20" />
            <text
              x={p[0] + 7}
              y={p[1] + 3}
              fontSize="9"
              fontFamily="IBM Plex Mono"
              fill="#1E2F37"
              stroke="#F5F4EE"
              strokeWidth="2"
              paintOrder="stroke"
            >
              {c.name}
            </text>
          </g>
        );
      })}

      {/* Full province names with figures: all provinces in full screen, priority provinces otherwise */}
      {expanded
        ? geo.features.map(provinceLabel)
        : showPriorityLabels
          ? geo.features.filter((f) => (heat[f.properties.name] ?? 0) >= 3).map(provinceLabel)
          : null}

      {/* Compass */}
      <g transform={`translate(${width - 44}, 46)`} pointerEvents="none">
        <circle r="18" fill="none" stroke="#C2BCAA" strokeWidth="0.8" />
        <path d="M 0 -14 L 4 2 L 0 -1 L -4 2 Z" fill="#0C1A20" />
        <path d="M 0 14 L 4 -2 L 0 1 L -4 -2 Z" fill="#C2BCAA" />
        <text x="0" y="-22" fontSize="9" fontFamily="IBM Plex Mono" fontWeight="700" textAnchor="middle" fill="#0C1A20">N</text>
      </g>

      {/* In-map legend */}
      <g transform={`translate(${width - 196}, ${height - 124})`} pointerEvents="none" data-testid="map-legend">
        <rect x="0" y="0" width="176" height="104" fill="#F8F6EF" fillOpacity="0.94" stroke="#C2BCAA" strokeWidth="0.8" />
        <text x="10" y="17" fontSize="8.5" fontFamily="IBM Plex Mono" letterSpacing="1.4" fill="#5B6A72">PRESSURE INDEX</text>
        {[4, 3, 2, 0].map((lvl, i) => (
          <g key={`legend-${lvl}`} transform={`translate(10, ${34 + i * 17})`}>
            <rect x="0" y="-7" width="10" height="8" fill={LEVEL_META[lvl].color} stroke="#0C1A20" strokeWidth="0.4" />
            <text x="17" y="0" fontSize="9" fontFamily="IBM Plex Mono" fill="#1E2F37">
              {LEVEL_META[lvl].label}
            </text>
            <text x="150" y="0" fontSize="9" fontFamily="IBM Plex Mono" fill="#5B6A72" textAnchor="end">
              {lvl === 4 ? "≥90%" : lvl === 3 ? "≥80%" : lvl === 2 ? "≥70%" : "<70%"}
            </text>
          </g>
        ))}
      </g>

      <g transform="translate(20, 20)">
        <text x="0" y="0" fontSize="9" fontFamily="IBM Plex Mono" letterSpacing="2" fill="#5B6A72">REPUBLIC OF SOUTH AFRICA · PROVINCIAL CAPACITY</text>
      </g>
      <g transform={`translate(20, ${height - 16})`}>
        <text x="0" y="0" fontSize="8" fontFamily="IBM Plex Mono" letterSpacing="1" fill="#5B6A72">FIG. 01 · HEALTHGRID PRESSURE MAP · CURRENT</text>
      </g>
    </svg>
  );
}
