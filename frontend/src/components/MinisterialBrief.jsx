import React, { useState } from "react";
import { api } from "@/lib/api";
import { generateMinisterialBriefPDF } from "@/lib/pdf";
import { FileDown, BrainCircuit, Sparkles } from "lucide-react";

export default function MinisterialBrief() {
  const [brief, setBrief] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post("/ai/ministerial-brief");
      setBrief(r.data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="frame-ink p-6" data-testid="ministerial-card">
      <div className="flex items-start justify-between mb-4 gap-4 flex-wrap">
        <div>
          <div className="eyebrow text-[#9EA89B] mb-2 flex items-center gap-2"><BrainCircuit size={12} /> Ministerial Briefing Mode</div>
          <div className="font-display text-2xl text-[#F5F4EE] leading-tight">One-tap brief for the Hon. Minister.</div>
          <div className="text-xs text-[#C3BFB1] mt-1">AI-composed long-form brief, formatted as official PDF.</div>
        </div>
        <div className="flex gap-2">
          <button className="btn-outline text-[#F5F4EE] border-[#C3BFB1]" onClick={run} disabled={busy} data-testid="ministerial-generate-btn">
            <Sparkles size={13} /> {busy ? "Composing…" : brief ? "Recompose" : "Compose brief"}
          </button>
          {brief && (
            <button className="btn-ink" style={{ background: "var(--accent-2)", borderColor: "var(--accent-2)" }} onClick={() => generateMinisterialBriefPDF(brief)} data-testid="ministerial-download-btn">
              <FileDown size={13} /> Download PDF
            </button>
          )}
        </div>
      </div>

      {brief && (
        <div className="bg-[#F5F4EE] text-[var(--ink)] p-6 rise" data-testid="ministerial-preview">
          <div className="text-[10px] mono uppercase tracking-[0.18em] text-[color:var(--muted)] mb-2">Prepared for: {brief.prepared_for} · Prepared by: {brief.prepared_by}</div>
          {["HEADLINE", "NATIONAL STATE", "OPERATIONAL RISKS", "RECOMMENDED ACTIONS", "INTEROPERABILITY POSTURE"].map((k) => (
            <div key={k} className="py-3 border-b" style={{ borderColor: "var(--line)" }}>
              <div className="eyebrow mb-1" style={{ color: "var(--accent-2)" }}>§ {k}</div>
              <div className="text-sm leading-relaxed">{brief.sections?.[k] || "—"}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
