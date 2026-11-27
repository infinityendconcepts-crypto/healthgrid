import React, { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SectionTitle } from "@/components/Primitives";
import { ArrowRight, ShieldCheck, UserRoundPlus } from "lucide-react";

const PROVINCES = [
  "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
  "Mpumalanga", "Northern Cape", "North West", "Western Cape",
];

const splitList = (value) => value.split(",").map((s) => s.trim()).filter(Boolean);

export default function NewPatient() {
  const nav = useNavigate();
  const user = getUser();

  const [facilities, setFacilities] = useState([]);
  const [form, setForm] = useState({
    name: "",
    national_id: "",
    dob: "",
    gender: "O",
    province: "",
    home_facility: user?.facility_id || "",
    phone: "",
    allergies: "",
    conditions: "",
    consent_data_share: true,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/facilities").then((r) => setFacilities(r.data)).catch(() => {});
  }, []);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e?.preventDefault();
    if (!form.name.trim() || !form.national_id.trim() || !form.dob) {
      setErr("Name, national ID and date of birth are required.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const r = await api.post("/patients", {
        ...form,
        name: form.name.trim(),
        national_id: form.national_id.trim(),
        allergies: splitList(form.allergies),
        conditions: splitList(form.conditions),
      });
      toast.success(`Patient record ${r.data.id} created`);
      nav(`/app/patients/${r.data.id}`);
    } catch (e2) {
      setErr(e2.response?.data?.detail || "Could not save the patient record. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <div className="eyebrow mb-2">§ New patient</div>
        <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">Register a patient record</h1>
        <p className="text-sm text-[color:var(--muted)] mt-2">
          Creates a longitudinal record on the HealthGrid interoperability layer. The patient can then be referred between facilities.
        </p>
      </div>

      <form onSubmit={submit} className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7 frame p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Full name *</label>
              <input className="input-box" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Thabo Mahlangu" data-testid="new-patient-name" />
            </div>
            <div>
              <label className="eyebrow block mb-2">National ID *</label>
              <input className="input-box" value={form.national_id} onChange={(e) => set("national_id", e.target.value)} placeholder="e.g. SA-870214512345-082" data-testid="new-patient-id" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Date of birth *</label>
              <input type="date" className="input-box" value={form.dob} onChange={(e) => set("dob", e.target.value)} data-testid="new-patient-dob" />
            </div>
            <div>
              <label className="eyebrow block mb-2">Gender</label>
              <select className="input-box" value={form.gender} onChange={(e) => set("gender", e.target.value)} data-testid="new-patient-gender">
                <option value="O">Other / not specified</option>
                <option value="M">Male</option>
                <option value="F">Female</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Province</label>
              <input className="input-box" list="hg-provinces" value={form.province} onChange={(e) => set("province", e.target.value)} placeholder="Select or type" data-testid="new-patient-province" />
              <datalist id="hg-provinces">
                {PROVINCES.map((p) => <option key={p} value={p} />)}
              </datalist>
            </div>
            <div>
              <label className="eyebrow block mb-2">Home facility</label>
              <select className="input-box" value={form.home_facility} onChange={(e) => set("home_facility", e.target.value)} data-testid="new-patient-facility">
                <option value="">— None —</option>
                {facilities.map((f) => <option key={f.id} value={f.id}>{`${f.name} · ${f.province}`}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="eyebrow block mb-2">Mobile number (optional)</label>
            <input type="tel" className="input-box" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+27 82 123 4567" data-testid="new-patient-phone" />
            <p className="text-[11px] text-[color:var(--muted)] mt-1">Used for SMS and WhatsApp referral updates when a gateway is connected.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="eyebrow block mb-2">Allergies</label>
              <input className="input-box" value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="Comma separated, e.g. penicillin, latex" data-testid="new-patient-allergies" />
            </div>
            <div>
              <label className="eyebrow block mb-2">Conditions</label>
              <input className="input-box" value={form.conditions} onChange={(e) => set("conditions", e.target.value)} placeholder="Comma separated, e.g. hypertension, asthma" data-testid="new-patient-conditions" />
            </div>
          </div>

          <label className="flex items-start gap-3 cell-border p-3 cursor-pointer">
            <input type="checkbox" checked={form.consent_data_share} onChange={(e) => set("consent_data_share", e.target.checked)} className="mt-0.5 accent-[color:var(--accent)]" data-testid="new-patient-consent" />
            <span className="text-xs text-[color:var(--ink-2)] leading-relaxed">
              <span className="font-medium">Data-sharing consent granted.</span> The record can be viewed across connected facilities for care coordination. This can be revoked later from the patient record.
            </span>
          </label>

          {err && <div className="pill pill-critical wrap-anywhere" data-testid="new-patient-error">{err}</div>}

          <button type="submit" className="btn-ink" disabled={busy} data-testid="new-patient-submit">
            <ArrowRight size={14} /> {busy ? "Saving record…" : "Create patient record"}
          </button>
        </div>

        <div className="col-span-12 lg:col-span-5 frame p-6">
          <SectionTitle eyebrow="§ What happens next" title="A record, not just a name" right={<UserRoundPlus size={16} className="text-[color:var(--accent)]" />} />
          <div className="space-y-4 mt-5">
            {[
              ["1", "Unique patient ID", "A longitudinal ID is generated and linked to the national ID, enabling safe matching across facilities."],
              ["2", "Ready to refer", "Issue a digital referral from the patient record or the referral page — routing suggestions use capacity and specialty."],
              ["3", "Patient can track it", "Referral progress is visible to the patient and family at /track without exposing clinical details."],
            ].map(([n, title, body]) => (
              <div key={n} className="cell-border p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-6 h-6 flex items-center justify-center mono text-[11px]" style={{ background: "var(--ink)", color: "#F5F4EE" }}>{n}</span>
                  <span className="font-display text-base font-semibold">{title}</span>
                </div>
                <p className="text-xs text-[color:var(--muted)] leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
          <div className="ruler my-5" />
          <div className="flex items-start gap-2 text-[11px] mono uppercase tracking-wider text-[color:var(--muted)]">
            <ShieldCheck size={13} className="shrink-0 mt-0.5" />
            <span className="wrap-anywhere">POPIA · Every create and view is written to the audit log</span>
          </div>
        </div>
      </form>
    </div>
  );
}
