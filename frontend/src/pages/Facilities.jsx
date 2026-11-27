import React, { useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import { SectionTitle } from "@/components/Primitives";
import { Pencil, Plus, Search, X } from "lucide-react";

const TYPES = ["clinic", "district_hospital", "tertiary_hospital", "pharmacy", "lab"];

const EMPTY = {
  name: "", type: "clinic", province: "Gauteng", capacity_beds: 0,
  occupied_beds: 0, icu_total: 0, icu_occupied: 0, er_queue: 0, specialties: "",
};

const toForm = (f) => ({
  name: f.name || "", type: f.type || "clinic", province: f.province || "",
  capacity_beds: f.capacity_beds || 0, occupied_beds: f.occupied_beds || 0,
  icu_total: f.icu_total || 0, icu_occupied: f.icu_occupied || 0,
  er_queue: f.er_queue || 0, specialties: (f.specialties || []).join(", "),
});

export default function Facilities() {
  const me = getUser() || {};
  const canCreate = ["doh", "hospital_admin"].includes(me.role);
  const canEdit = (fid) => canCreate || me.facility_id === fid;
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () => api.get("/facilities").then((r) => setList(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((f) => [f.name, f.type, f.province, ...(f.specialties || [])]
      .some((v) => String(v || "").toLowerCase().includes(needle)));
  }, [list, search]);

  const openAdd = () => { setEditing("new"); setForm(EMPTY); setError(""); };
  const openEdit = (f) => { setEditing(f.id); setForm(toForm(f)); setError(""); };

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        type: form.type.trim(),
        province: form.province.trim(),
        specialties: form.specialties.split(",").map((s) => s.trim()).filter(Boolean),
      };
      if (editing === "new") await api.post("/facilities", payload);
      else await api.patch(`/facilities/${editing}`, payload);
      await load();
      setEditing(null);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not save the facility.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="eyebrow mb-2">§ Facility network</div>
          <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Connected facilities</h1>
          <p className="text-sm text-[color:var(--muted)] mt-2 max-w-2xl">Facilities exchanging FHIR resources on the HealthGrid network. Search the registry, add a site or update its capacity profile.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={13} className="absolute left-3 top-3 text-[color:var(--muted)]" />
            <input className="input-box pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, province, specialty" data-testid="facility-search" />
          </div>
          {canCreate && <button className="btn-ink" onClick={openAdd} data-testid="add-facility-btn"><Plus size={13} /> Add facility</button>}
        </div>
      </div>

      {editing && (
        <form onSubmit={save} className="frame p-6 space-y-5" data-testid="facility-form">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <SectionTitle eyebrow="§ Registry" title={editing === "new" ? "Add a facility" : `Edit ${form.name}`} />
            <button type="button" className="btn-ghost" onClick={() => setEditing(null)} data-testid="facility-form-close"><X size={13} /> Close</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="eyebrow block mb-2">Facility name *</label>
              <input className="input-box" value={form.name} onChange={(e) => set("name", e.target.value)} data-testid="facility-name" />
            </div>
            <div>
              <label className="eyebrow block mb-2">Type</label>
              <select className="input-box" value={form.type} onChange={(e) => set("type", e.target.value)} data-testid="facility-type">
                {TYPES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
              </select>
            </div>
            <div>
              <label className="eyebrow block mb-2">Province</label>
              <input className="input-box" value={form.province} onChange={(e) => set("province", e.target.value)} data-testid="facility-province" />
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              ["capacity_beds", "Total beds"], ["occupied_beds", "Occupied beds"],
              ["icu_total", "ICU beds"], ["icu_occupied", "ICU occupied"],
              ["er_queue", "ER queue"],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="eyebrow block mb-2">{label}</label>
                <input type="number" min="0" className="input-box" value={form[key]} onChange={(e) => set(key, Number(e.target.value))} data-testid={`facility-${key}`} />
              </div>
            ))}
            <div className="col-span-2 md:col-span-3">
              <label className="eyebrow block mb-2">Specialties</label>
              <input className="input-box" value={form.specialties} onChange={(e) => set("specialties", e.target.value)} placeholder="Comma separated" data-testid="facility-specialties" />
            </div>
          </div>
          {error && <div className="pill pill-critical wrap-anywhere" data-testid="facility-error">{error}</div>}
          <button type="submit" className="btn-ink" disabled={busy || !form.name.trim()} data-testid="facility-save">{busy ? "Saving…" : "Save facility"}</button>
        </form>
      )}

      <div className="frame p-0 table-scroll">
        <table className="w-full text-sm">
          <thead style={{ background: "var(--bg-grid)" }}>
            <tr className="text-left text-[10px] mono uppercase tracking-wider text-[color:var(--muted)]">
              <th className="px-4 py-3">Facility</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Province</th>
              <th className="px-4 py-3">Beds</th>
              <th className="px-4 py-3">ICU</th>
              <th className="px-4 py-3">ER Queue</th>
              <th className="px-4 py-3">Specialties</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {visible.map((f) => (
              <tr key={f.id} className="border-t" style={{ borderColor: "var(--line)" }} data-testid={`facility-row-${f.id}`}>
                <td className="px-4 py-3 font-medium">{f.name}</td>
                <td className="px-4 py-3 text-xs mono">{f.type.replace("_", " ")}</td>
                <td className="px-4 py-3 text-xs">{f.province}</td>
                <td className="px-4 py-3 mono text-xs">{f.capacity_beds ? `${f.occupied_beds}/${f.capacity_beds}` : "—"}</td>
                <td className="px-4 py-3 mono text-xs">{f.icu_total ? `${f.icu_occupied}/${f.icu_total}` : "—"}</td>
                <td className="px-4 py-3 mono text-xs">{f.er_queue || "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {f.specialties?.slice(0, 4).map((s) => <span key={s} className="pill pill-neutral text-[9px]">{s}</span>)}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {canEdit(f.id) ? (
                    <button className="text-[color:var(--muted)] hover:text-[color:var(--accent)]" onClick={() => openEdit(f)} data-testid={`facility-edit-${f.id}`}>
                      <Pencil size={13} />
                    </button>
                  ) : (
                    <span className="text-[10px] mono text-[color:var(--muted)]">read only</span>
                  )}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan="8" className="px-4 py-6 text-center text-sm text-[color:var(--muted)]">No facilities match this search.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
