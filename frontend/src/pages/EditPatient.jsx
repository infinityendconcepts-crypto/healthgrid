import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { SectionTitle } from "@/components/Primitives";
import { ArrowLeft, Save } from "lucide-react";

const PROVINCES = [
  "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
  "Mpumalanga", "Northern Cape", "North West", "Western Cape",
];

const splitList = (value) => value.split(",").map((s) => s.trim()).filter(Boolean);
const joinList = (value) => (Array.isArray(value) ? value.join(", ") : "");

export default function EditPatient() {
  const { id } = useParams();
  const nav = useNavigate();
  const [form, setForm] = useState(null);
  const [facilities, setFacilities] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get(`/patients/${id}`).then((r) => setForm({
      name: r.data.name || "",
      national_id: r.data.national_id || "",
      dob: r.data.dob || "",
      gender: r.data.gender || "O",
      phone: r.data.phone || "",
      province: r.data.province || "",
      home_facility: r.data.home_facility || "",
      allergies: joinList(r.data.allergies),
      conditions: joinList(r.data.conditions),
      consent_data_share: Boolean(r.data.consent_data_share),
    })).catch((e) => setErr(e.response?.data?.detail || "Patient record not found"));
    api.get("/facilities").then((r) => setFacilities(r.data)).catch(() => {});
  }, [id]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e?.preventDefault();
    if (!form.name.trim()) {
      setErr("Full name is required.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await api.patch(`/patients/${id}`, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        province: form.province.trim(),
        home_facility: form.home_facility || null,
        allergies: splitList(form.allergies),
        conditions: splitList(form.conditions),
        consent_data_share: form.consent_data_share,
      });
      toast.success(`Patient record ${id} updated`);
      nav(`/app/patients/${id}`);
    } catch (e2) {
      setErr(e2.response?.data?.detail || "Could not update the patient record.");
    } finally {
      setBusy(false);
    }
  };

  if (!form) {
    return <div className="text-sm text-[color:var(--muted)]" data-testid="edit-patient-loading">{err || "Loading patient record…"}</div>;
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <button onClick={() => nav(`/app/patients/${id}`)} className="text-[11px] mono uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] flex items-center gap-1" data-testid="edit-patient-back">
        <ArrowLeft size={12} /> Back to record
      </button>

      <div>
        <div className="eyebrow mb-2">§ Patient record · {id}</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Edit patient record</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2">Update contact details, home facility, care flags and consent. Every change is written to the POPIA audit trail.</p>
      </div>

      <form onSubmit={submit} className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7 frame p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Full name *</label>
              <input className="input-box" value={form.name} onChange={(e) => set("name", e.target.value)} data-testid="edit-patient-name" />
            </div>
            <div>
              <label className="eyebrow block mb-2">National ID</label>
              <input className="input-box mono" value={form.national_id} readOnly data-testid="edit-patient-id" />
              <p className="text-[11px] text-[color:var(--muted)] mt-1">The national identifier cannot be changed. Create a new record if the identifier was incorrect.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Date of birth</label>
              <input type="date" className="input-box" value={form.dob} readOnly />
            </div>
            <div>
              <label className="eyebrow block mb-2">Gender</label>
              <input className="input-box capitalize" value={{ M: "Male", F: "Female", O: "Other / not specified" }[form.gender] || form.gender} readOnly />
            </div>
          </div>

          <div>
            <label className="eyebrow block mb-2">Mobile number</label>
            <input type="tel" className="input-box" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+27 82 123 4567" data-testid="edit-patient-phone" />
            <p className="text-[11px] text-[color:var(--muted)] mt-1">Required before SMS or WhatsApp referral updates can be sent.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Province</label>
              <input className="input-box" list="hg-edit-provinces" value={form.province} onChange={(e) => set("province", e.target.value)} data-testid="edit-patient-province" />
              <datalist id="hg-edit-provinces">
                {PROVINCES.map((p) => <option key={p} value={p} />)}
              </datalist>
            </div>
            <div>
              <label className="eyebrow block mb-2">Home facility</label>
              <select className="input-box" value={form.home_facility} onChange={(e) => set("home_facility", e.target.value)} data-testid="edit-patient-facility">
                <option value="">— None —</option>
                {facilities.map((f) => <option key={f.id} value={f.id}>{`${f.name} · ${f.province}`}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Allergies</label>
              <input className="input-box" value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="Comma separated" data-testid="edit-patient-allergies" />
            </div>
            <div>
              <label className="eyebrow block mb-2">Conditions</label>
              <input className="input-box" value={form.conditions} onChange={(e) => set("conditions", e.target.value)} placeholder="Comma separated" data-testid="edit-patient-conditions" />
            </div>
          </div>

          <label className="flex items-start gap-3 cell-border p-3 cursor-pointer">
            <input type="checkbox" checked={form.consent_data_share} onChange={(e) => set("consent_data_share", e.target.checked)} className="mt-0.5 accent-[color:var(--accent)]" data-testid="edit-patient-consent" />
            <span className="text-xs text-[color:var(--ink-2)] leading-relaxed">
              <span className="font-medium">Data-sharing consent granted.</span> Revoking consent restricts cross-facility views of this record to direct care teams.
            </span>
          </label>

          {err && <div className="pill pill-critical wrap-anywhere" data-testid="edit-patient-error">{err}</div>}

          <div className="flex gap-3 flex-wrap">
            <button type="submit" className="btn-ink" disabled={busy} data-testid="edit-patient-submit">
              <Save size={14} /> {busy ? "Saving…" : "Save changes"}
            </button>
            <button type="button" className="btn-outline" onClick={() => nav(`/app/patients/${id}`)} disabled={busy}>Cancel</button>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ Governance" title="Audited changes" />
          <div className="space-y-3 mt-5 text-sm text-[color:var(--ink-2)] leading-relaxed">
            <p>Name, contact details, care flags and consent are editable here. Identity fields and the national ID remain immutable.</p>
            <p>Each save records the acting user, changed fields and timestamp in the compliance log.</p>
            <p>Patient-facing referral tracking never exposes clinical detail from this record.</p>
          </div>
        </div>
      </form>
    </div>
  );
}
