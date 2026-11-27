# HealthGrid Africa — Product Requirements (PRD)

## Original Problem Statement
National-scale health interoperability and patient-flow platform for South Africa's Department of Health — codenamed **HealthGrid Africa**. Sits *above* clinics, hospitals, pharmacies, labs and ambulances as an FHIR R4 interoperability layer. Aligns with NHI. Africa-first, offline-capable, exportable to SADC.

## User Personas
1. **DoH Director** (doh@healthgrid.za) — morning brief, outbreak signals, capacity hotspots, ministerial PDF.
2. **Hospital Admin** (admin@chrishani.za) — facility ops, referrals, ICU, stock, incidents.
3. **Hospital Clinician** (clinician@gsh.za) — longitudinal record, AI triage, referral inbox.
4. **CHW** (nurse@soweto.za) — patient lookup, AI-routed referrals, offline drafts.
5. **Patient / family (public)** — no login; track referrals.

## Architecture
- **Backend**: FastAPI + MongoDB, `/api/*`, bearer token. Idempotent self-seed per collection.
- **AI**: emergentintegrations LlmChat with `EMERGENT_LLM_KEY` → Claude `claude-sonnet-4-6`. Graceful fallbacks.
- **Frontend**: React 19 + Router 7, Tailwind, Fraunces + IBM Plex. PWA service worker. jspdf. d3-geo for accurate SA map.
- **i18n**: en / isiZulu / Afrikaans / isiXhosa.

## Implementations

### Iteration 1 (MVP)
Landing, login, role-based shells, National Dashboard, Facility Admin, Clinic/CHW, Smart Referrals, Longitudinal Patient Records (FHIR view + consent), AI Operations, Interoperability, POPIA/GRC, Public referral tracker. 28/28 backend tests.

### Iteration 2 ("add all 8")
Ministerial Briefing PDF, SMS/WhatsApp notifications (Twilio MOCKED), Offline-first CHW PWA, Multilingual UI, More accurate SA map (hand-traced), Outbreak Surveillance, Medico-Legal incident workflow, API Marketplace. 39/39 backend tests.

### Iteration 3 ("drill-down + correct map")
- ✅ **Real geographic SA map** — replaced hand-traced polygons with simplified TopoJSON of 9 actual SA provinces (89KB), rendered with d3-geo `geoIdentity().reflectY(true).fitSize`. Cities, province codes, facility markers all geo-anchored.
- ✅ **Outbreak drill-down** — clicking any province on the Outbreak map (or in the table/bar-chart) opens a right-pane panel with: weekly 12-week count chart for that province + facility-level breakdown (recent vs prior, delta%, signal badge). New endpoint `GET /api/outbreak/province/{province}?syndrome=...`.
- ✅ Active-signal table rows + province series rows are now clickable to jump straight to that province's drill-down.
- 48/48 backend tests · all frontend flows verified.

## Test Status
- Iteration 1: 100% (28/28).
- Iteration 2: 100% (39/39).
- Iteration 3: 100% (48/48).
- Iteration 4: 100% (56/56). Zero bugs.

## Backlog (P1)
- Real Twilio integration for SMS/WhatsApp (currently MOCKED).
- TTL index on `db.sessions`, Pydantic Enum on referral / incident status.
- Split `server.py` (>1085 lines) into routers/ modules (auth, referrals, outbreak, incidents, notifications, marketplace, ai, kpis).

## Backlog (P2)
- Provincial filter on national dashboard.
- Equipment & pharmaceutical compliance hooks.
- API marketplace self-serve onboarding (issue API keys).
- Stripe-based provincial-tier billing.

## Files of Note
- `/app/backend/server.py`
- `/app/frontend/src/App.js`, `components/Shell.jsx`, `components/SAMapReal.jsx`, `components/MinisterialBrief.jsx`
- `/app/frontend/src/lib/{api.js,i18n.jsx,pdf.js}`
- `/app/frontend/src/pages/*.jsx` (16 routes)
- `/app/frontend/public/sa-provinces.geojson` (89KB)
- `/app/frontend/public/sw.js`
- `/app/memory/test_credentials.md`

## Export (Jun 2026)
- Full project JSON export at `/app/frontend/public/healthgrid-africa-export.json` (served at `/healthgrid-africa-export.json`): PRD, stack, endpoints, 37 source files, seed data snapshot. Secrets/passwords redacted.
- Iteration 5: "Download project JSON" button in sidebar (doh + hospital_admin only) → `GET /api/admin/export` builds a live export (PRD, endpoints, 37 source files, full data snapshot), redacts passwords/LLM key, writes audit_log entry. Toaster added to App.js.
- Iteration 6: "Download data (FHIR)" sidebar button (doh + hospital_admin) → `GET /api/admin/export/fhir` returns a FHIR R4 Bundle (collection): facilities as Organization + Location (with capacity extension), referrals as ServiceRequest, outbreak counts as Observation. Validated against R4B schema with fhir.resources. Audit-logged.
