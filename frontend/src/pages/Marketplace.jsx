import React, { useEffect, useState } from "react";
import { api, API } from "@/lib/api";
import { SectionTitle, KpiCard, StatusPill } from "@/components/Primitives";
import { Code2, Webhook, Zap } from "lucide-react";

const CATEGORY_PILLS = {
  patient: "routine",
  clinical: "info",
  pharmacy: "urgent",
  lab: "routine",
  referral: "info",
  consent: "routine",
  events: "urgent",
};

export default function Marketplace() {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    api.get("/marketplace").then((r) => { setData(r.data); setSelected(r.data.endpoints[0]); });
  }, []);

  if (!data) return null;

  const totalCalls = data.endpoints.reduce((a, b) => a + b.calls_30d, 0);
  const totalConsumers = data.consumer_categories.reduce((a, b) => a + b.count, 0);

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow mb-2">§ API Marketplace</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">FHIR R4 endpoint catalog</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Public hospitals, medical aids, NGOs and SADC partners consume HealthGrid through standardised FHIR endpoints. Every call consent-gated and audited.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard testId="mp-kpi-endpoints" label="Catalogued endpoints" value={data.endpoints.length} />
        <KpiCard testId="mp-kpi-consumers" label="Source systems" value={totalConsumers} sub={`${data.consumer_categories.length} connected`} />
        <KpiCard testId="mp-kpi-calls" label="Records exchanged" value={totalCalls.toLocaleString()} sub="from interop log" />
        <KpiCard testId="mp-kpi-rate" label="Registry status" value="Active" sub="FHIR R4 catalog" />
      </div>

      <div className="frame p-6">
        <SectionTitle eyebrow="§ Exchange partners" title="Source systems in the log" />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {data.consumer_categories.map((c, i) => (
            <div key={c.name} className="cell-border p-4" data-testid={`consumer-${i}`}>
              <div className="eyebrow mb-2">{c.name}</div>
              <div className="kpi-num">{c.count}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-5">
          <SectionTitle eyebrow="§ Catalog" title="Endpoints" />
          <div className="space-y-2">
            {data.endpoints.map((e) => (
              <button key={e.id} onClick={() => setSelected(e)} className={`block w-full text-left cell-border p-4 hover:border-[color:var(--ink)] ${selected?.id === e.id ? "border-[color:var(--ink)] bg-[color:var(--bg-grid)]/40" : ""}`} data-testid={`endpoint-${e.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-[9px] mono font-bold px-1.5 py-0.5 ${e.method === "GET" ? "bg-[color:var(--accent)] text-white" : "bg-[color:var(--accent-2)] text-white"}`}>{e.method}</span>
                      <StatusPill status={CATEGORY_PILLS[e.category] || "routine"}>{e.category}</StatusPill>
                    </div>
                    <div className="text-sm font-medium wrap-anywhere">{e.title}</div>
                    <div className="text-[10px] mono text-[color:var(--muted)] wrap-anywhere">{e.path}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] mono text-[color:var(--muted)] uppercase tracking-wider">sources</div>
                    <div className="kpi-num text-base">{e.consumers}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {selected && (
          <div className="col-span-12 lg:col-span-7">
            <SectionTitle eyebrow={`§ ${selected.method} · ${selected.category}`} title={selected.title} right={<Code2 size={18} className="text-[color:var(--accent)]" />} />
            <div className="frame p-6">
              <div className="eyebrow mb-2">Endpoint</div>
              <div className="font-mono text-sm break-all bg-[color:var(--bg-grid)] p-3" data-testid="endpoint-path">{selected.method} {selected.path}</div>
              <p className="text-sm text-[color:var(--ink-2)] mt-4 leading-relaxed">{selected.desc}</p>

              <div className="ruler my-4" />
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div><div className="eyebrow mb-1">Source systems</div><div className="kpi-num">{selected.consumers}</div></div>
                <div><div className="eyebrow mb-1">Calls · 30d</div><div className="kpi-num">{selected.calls_30d.toLocaleString()}</div></div>
              </div>

              <div className="ruler my-4" />
              <div className="eyebrow mb-2">Example request</div>
              <div className="bg-[color:var(--ink)] text-[#C3BFB1] p-4 font-mono text-xs leading-relaxed">
                <span className="text-[var(--accent-2)]">curl</span> -X {selected.method} \<br />
                &nbsp;&nbsp;<span className="text-[#9EA89B]">{API}</span>{selected.path}<br />
                &nbsp;&nbsp;-H <span className="text-[#9EA89B]">"Authorization: Bearer &lt;token&gt;"</span> \<br />
                &nbsp;&nbsp;-H <span className="text-[#9EA89B]">"Accept: application/fhir+json"</span>
              </div>

              <div className="ruler my-4" />
              <div className="eyebrow mb-2">Compliance</div>
              <div className="flex flex-wrap gap-2">
                <span className="pill pill-routine">POPIA gated</span>
                <span className="pill pill-routine">FHIR R4</span>
                <span className="pill pill-routine">Audit logged</span>
                <span className="pill pill-routine">Consent verified</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
