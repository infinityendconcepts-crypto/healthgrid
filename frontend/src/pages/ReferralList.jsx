import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SectionTitle, StatusPill } from "@/components/Primitives";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";

export default function ReferralList() {
  const [referrals, setReferrals] = useState([]);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");

  useEffect(() => {
    api.get("/referrals").then((r) => setReferrals(r.data));
  }, []);

  const rows = referrals.filter((r) => {
    if (filter !== "all" && r.status !== filter) return false;
    if (q && !(`${r.id} ${r.patient_name} ${r.reason}`).toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Referrals</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Referral flow</h1>
        </div>
        <Link to="/app/referrals/new" className="btn-ink" data-testid="list-new-referral">New referral →</Link>
      </div>

      <div className="frame p-4 flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 px-3 py-2 border" style={{ borderColor: "var(--line)" }}>
          <Search size={13} className="text-[color:var(--muted)]" />
          <input className="bg-transparent text-sm outline-none w-72" placeholder="Search by ID, patient, reason" value={q} onChange={(e) => setQ(e.target.value)} data-testid="referral-search" />
        </div>
        <div className="flex gap-1">
          {["all", "created", "accepted", "in_transit", "arrived", "seen", "rejected"].map((s) => (
            <button key={s} onClick={() => setFilter(s)} className={`px-3 py-2 text-[10px] mono uppercase tracking-wider border ${filter === s ? "bg-[color:var(--ink)] text-[#F5F4EE] border-[color:var(--ink)]" : "border-[color:var(--line)] text-[color:var(--muted)]"}`} data-testid={`filter-${s}`}>{s.replace("_", " ")}</button>
          ))}
        </div>
      </div>

      <div className="frame p-0 table-scroll">
        <table className="w-full text-sm">
          <thead style={{ background: "var(--bg-grid)" }}>
            <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">From</th>
              <th className="px-4 py-3">To</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Urgency</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t hover:bg-[color:var(--bg-grid)]/30" style={{ borderColor: "var(--line)" }} data-testid={`referral-row-${r.id}`}>
                <td className="px-4 py-3 mono text-xs"><Link to={`/app/referrals/${r.id}`} className="text-[color:var(--accent)] hover:underline">{r.id}</Link></td>
                <td className="px-4 py-3">{r.patient_name}</td>
                <td className="px-4 py-3 text-xs text-[color:var(--muted)]">{r.from_facility_name}</td>
                <td className="px-4 py-3 text-xs">{r.to_facility_name}</td>
                <td className="px-4 py-3 text-xs min-w-[240px] max-w-[360px] wrap-anywhere">{r.reason}</td>
                <td className="px-4 py-3"><StatusPill status={r.urgency} /></td>
                <td className="px-4 py-3"><StatusPill status={r.status}>{r.status.replace("_", " ")}</StatusPill></td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan="7" className="px-4 py-10 text-center text-sm text-[color:var(--muted)]">No referrals match the current filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
