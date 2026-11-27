import React from "react";

export const StatusPill = ({ status, children, testId }) => {
  const map = {
    critical: "pill-critical",
    urgent: "pill-urgent",
    routine: "pill-routine",
    created: "pill-info",
    accepted: "pill-info",
    in_transit: "pill-urgent",
    arrived: "pill-routine",
    seen: "pill-routine",
    rejected: "pill-critical",
    ok: "pill-routine",
    warn: "pill-urgent",
    high: "pill-critical",
    medium: "pill-urgent",
    low: "pill-info",
  };
  const cls = map[status] || "pill-neutral";
  return (
    <span className={`pill ${cls}`} data-testid={testId}>
      {children || status}
    </span>
  );
};

export const KpiCard = ({ label, value, sub, testId }) => (
  <div className="frame p-5" data-testid={testId}>
    <div className="eyebrow mb-3">{label}</div>
    <div className="kpi-num" data-testid={testId ? `${testId}-value` : undefined}>{value}</div>
    {sub && <div className="text-xs text-[color:var(--muted)] mt-2 font-mono">{sub}</div>}
  </div>
);

export const SectionTitle = ({ eyebrow, title, right }) => (
  <div className="flex items-end justify-between mb-4">
    <div>
      {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
      <h2 className="text-2xl md:text-3xl font-display font-semibold tracking-tight">{title}</h2>
    </div>
    {right}
  </div>
);

export const Empty = ({ children }) => (
  <div className="frame p-8 text-center text-sm text-[color:var(--muted)]">{children}</div>
);
