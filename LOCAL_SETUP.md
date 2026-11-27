# HealthGrid Africa — local preview

The site is a React 19 (CRA + Craco) frontend and a FastAPI backend.

## Run

```bash
# Terminal 1 — API (in-memory MongoDB via mongomock; seed data loads on startup)
cd backend
.venv/bin/python run_local.py          # http://localhost:8001

# Terminal 2 — frontend
cd frontend
export PATH=/Users/swigs/.nvm/versions/node/v24.13.0/bin:$PATH
export NODE_OPTIONS=--openssl-legacy-provider PORT=3100 BROWSER=none
corepack yarn start
```

Open **http://localhost:3100** (port 3000 was already in use on this machine; set `PORT=3000` if you want the default).

`frontend/.env` sets `REACT_APP_BACKEND_URL=http://localhost:8001`.

## Workspace accounts

All accounts use password `demo1234`:

| Role | Email |
| --- | --- |
| DoH Director | `doh@healthgrid.za` |
| Hospital Admin | `admin@chrishani.za` |
| Clinician | `clinician@gsh.za` |
| Community Health Worker | `nurse@soweto.za` |
| Hospital — Chris Hani Baragwanath | `hospital@chrishani.za` |
| Hospital — Groote Schuur | `hospital@grooteshuur.za` |
| Hospital — Polokwane Provincial | `hospital@polokwane.za` |
| Clinic — Zola Community | `clinic@zola.za` |
| Clinic — Khayelitsha Site B | `clinic@khayelitsha.za` |
| Clinic — Diepkloof PHC | `clinic@diepkloof.za` |

Hospital logins open the facility operations console; clinic logins open the clinic roster/triage console. Each account is scoped to its own `facility_id`.

## Patient referral tracking

Open **http://localhost:3100/track** (no login required) to search by patient name, national ID or referral number (e.g. `Thabo Mahlangu`, `ref-1002`). The tracker shows step-by-step progress including ambulance booking/pickup, lab test stages, medicine preparation/delivery and clinician review.

Hospital and clinic staff can mark individual steps complete from a referral detail page — this updates the same patient-visible tracker via `POST /api/referrals/{id}/progress`.

## Adding a patient record

Sign in, then open **Patient Records → Add patient** (or **http://localhost:3100/app/patients/new**). Enter the patient's name, national ID and date of birth; mobile number, province, home facility, allergies, conditions and data-sharing consent are optional. The record is created via `POST /api/patients`, gets a sequential `pat-XXX` ID, is written to the audit log, and opens on its detail page where a referral can be issued. National IDs are unique — a duplicate returns a `409`.

Open **Edit record** on any patient detail page to update contact details, home facility, care flags and consent. Identity fields and the national ID are immutable. Every change is captured in the compliance log.

Because the local API uses in-memory storage, added patients disappear on backend restart. Restarting also clears login sessions; the browser detects the resulting `401` and returns you to the sign-in page automatically, so just log in again.

## Notification delivery

SMS and WhatsApp messages are dispatched through configurable gateways. Set `SMS_GATEWAY_URL` and/or `WHATSAPP_GATEWAY_URL` (plus `NOTIFICATION_GATEWAY_TOKEN` if the provider requires a bearer token) in `backend/.env`. Without a configured gateway, messages are held in the delivery queue with status `queued` and can be retried later from the delivery log. Patient mobile numbers are stored on the record and masked in notification history.

## Operational behaviour

- Analytics cards and exports are calculated from stored patient, referral, facility and interop-log records — there are no placeholder series.
- KPI values, MPI identifier coverage, facility queues and marketplace call counts are derived from the same collections.
- Facility Network supports search, create and edit. National/hospital administrators can add sites; a facility account can only edit its own site.
- The pressure index drills through province → town/city → facility. "Highlight pressure" dims normal/watch areas and lists only critical/elevated records; map markers follow the active drill level.
- Active signals appear in a carousel above the pressure index with arrows, thumbnails and slide dots. The wide pressure map can be expanded to fill the viewport (native fullscreen where allowed, otherwise a viewport overlay). In full screen every province carries a full-name label with its pressure percentage and site count; outside full screen only critical/elevated provinces are labelled. The map also has an in-map legend, compass, city halos and selected-province outline.
- Referral posting accepts `client_ref`; re-sending the same reference returns the original referral instead of creating a duplicate. Offline drafts use this on reconnect.
- Field encounters are queued locally and `POST /api/field/sync` promotes them into the canonical longitudinal record with a `canonical_encounter_id`.
- Incidents advance one stage at a time (`open → triage → resolved → closed`); closed incidents are immutable. AI insight recommendations are written to the audit trail.
- Patient consent changes update both the record flag and the granular POPIA consent register. Break-glass access requires a coded justification and uses the signed-in actor.

## Notes

- `run_local.py` exists only for local preview. Production uses `server.py` with a real `MONGO_URL` (see `backend/.env.example`) and `uvicorn server:app`.
- AI endpoints gracefully fall back to curated responses when `EMERGENT_LLM_KEY` is unset.
- The frontend is a PWA; a service worker (`public/sw.js`) is registered in development.

## Extended platform modules (from the project plan)

Sign in and open **Platform Modules** in the sidebar (or `/app/platform`). The page has six tabs:

| Tab | Capabilities |
| --- | --- |
| FHIR R4 API | CapabilityStatement, resource registry, `search-type`, `read`, `_history`, and `POST` transactions |
| Unified Record | Longitudinal timeline, clinical summary, granular consent, break-glass, MPI/Jaro-Winkler matching, duplicate merge and offline sync conflicts |
| AI Operations | Six explainable AI modules, model registry, live capacity dashboard and AI referral routing |
| Field & Comms | Multilingual SMS/WhatsApp templates, opt-outs, virtual queues, offline encounter capture and sync |
| Analytics | Patient volume, utilisation, referral funnel, population health, API usage, CSV export and scheduled reports |
| Platform & GRC | SaaS tiers/subscriptions, ICD-10/SNOMED CT/LOINC terminology, POPIA processing register, subject requests and breach register |

The corresponding API lives in `backend/extensions.py` and is mounted from `backend/server.py`. It uses the same database as the core app, so the local mongomock runner and a real MongoDB deployment behave identically.
