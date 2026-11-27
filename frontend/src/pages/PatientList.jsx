import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Link } from "react-router-dom";
import { SectionTitle } from "@/components/Primitives";
import { Search, FileText, UserRoundPlus } from "lucide-react";

export default function PatientList() {
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState("");

  useEffect(() => {
    api.get("/patients").then((r) => setPatients(r.data));
  }, []);

  const rows = patients.filter((p) => !q || (`${p.name} ${p.national_id} ${p.province}`).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="eyebrow mb-2">§ Patients</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Longitudinal records</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2">Search consented longitudinal records across connected facilities.</p>
        </div>
        <Link to="/app/patients/new" className="btn-ink" data-testid="add-patient-btn">
          <UserRoundPlus size={14} /> Add patient
        </Link>
      </div>

      <div className="frame p-4 flex items-center gap-2 max-w-xl">
        <Search size={14} className="text-[color:var(--muted)]" />
        <input className="bg-transparent text-sm outline-none flex-1" placeholder="Search name, national ID, province" value={q} onChange={(e) => setQ(e.target.value)} data-testid="patient-search" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((p) => (
          <Link to={`/app/patients/${p.id}`} key={p.id} className="frame p-5 hover:border-[color:var(--ink)] transition-colors" data-testid={`patient-card-${p.id}`}>
            <div className="flex justify-between items-start mb-3">
              <div>
                <div className="font-display text-lg font-semibold">{p.name}</div>
                <div className="eyebrow mt-1">{p.province} · DOB {p.dob}</div>
              </div>
              <FileText size={14} className="text-[color:var(--muted)]" />
            </div>
            <div className="text-[11px] mono text-[color:var(--muted)] mb-3">{p.national_id}</div>
            <div className="ruler mb-3" />
            <div className="flex flex-wrap gap-1 text-[10px] mono">
              {(p.conditions || []).map((c) => <span key={c} className="pill pill-neutral">{c}</span>)}
              {(p.allergies || []).length > 0 && <span className="pill pill-urgent">allergy · {p.allergies.length}</span>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
