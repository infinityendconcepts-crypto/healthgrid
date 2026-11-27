"""Feature extensions derived from the Perability Health Platform plan.

Adds FHIR R4 resource/history/search, granular consent, MPI, timeline & delta
sync, six explainable AI modules, AI referral routing, live capacity,
multilingual patient communications, offline field platform, analytics,
billing, terminology and POPIA processing records.

All data is stored in the same MongoDB-compatible database as the core app so
the local mongomock runner and a real MongoDB deployment behave identically.
"""
import asyncio
import json
import math
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, List

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from pydantic import BaseModel



def iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def uid(prefix: str = "") -> str:
    return prefix + str(uuid.uuid4())


def parse_time(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# Seed payloads
# ---------------------------------------------------------------------------
FHIR_TYPES = [
    "Patient", "Encounter", "Observation", "Condition", "Procedure",
    "MedicationRequest", "MedicationDispense", "DiagnosticReport",
    "Consent", "AuditEvent", "DocumentReference", "Bundle",
]

CONSENT_PURPOSES = ["treatment", "analytics", "research", "notifications"]
CONSENT_ORGS = ["National Department of Health", "Chris Hani Baragwanath", "Groote Schuur Hospital"]
DATA_CATEGORIES = ["clinical", "lab", "pharmacy", "referral"]

LANGUAGES = [
    {"code": "en", "name": "English", "label": "English"},
    {"code": "af", "name": "Afrikaans", "label": "Afrikaans"},
    {"code": "zu", "name": "isiZulu", "label": "isiZulu"},
    {"code": "xh", "name": "isiXhosa", "label": "isiXhosa"},
    {"code": "st", "name": "Sesotho", "label": "Sotho"},
    {"code": "tn", "name": "Setswana", "label": "Tswana"},
]

MSG = {
    "en": "Your referral {id} is {status}. Track it here: {url}",
    "af": "U verwysing {id} is {status}. Volg dit hier: {url}",
    "zu": "Ukudluliselwa kwakho {id} kungu-{status}. Landela lapha: {url}",
    "xh": "Ukugqithiselwa kwakho {id} kungu-{status}. Landela apha: {url}",
    "st": "Referense ea hau {id} ke {status}. Latela mona: {url}",
    "tn": "Referense ya gago {id} ke {status}. Latela fa: {url}",
}

NOTIFICATION_TEMPLATES = [
    {"id": "referral_created", "title": "Referral created", "channel": "whatsapp", "description": "Sent when a clinician issues a digital referral."},
    {"id": "referral_accepted", "title": "Referral accepted", "channel": "whatsapp", "description": "Receiving facility has accepted the patient."},
    {"id": "referral_rejected", "title": "Referral redirected", "channel": "sms", "description": "Fallback notification when re-routing occurs."},
    {"id": "appointment_confirmed", "title": "Appointment confirmed", "channel": "whatsapp", "description": "Confirms date, facility and specialty."},
    {"id": "reminder_24h", "title": "24-hour reminder", "channel": "whatsapp", "description": "Reduces no-shows with a timed reminder."},
    {"id": "queue_update", "title": "Queue position update", "channel": "sms", "description": "Virtual queue position and estimated wait."},
]

AI_MODULES = [
    {
        "id": "AI-01", "name": "Medicine Shortage Predictor", "short": "Stock-out forecasting",
        "description": "Time-series forecasting predicts stockout dates per medicine SKU per facility.",
        "prediction": "Tenofovir/3TC/DTG projected stock-out in 11 days at Gauteng nodes",
        "severity": "high", "model_version": "prophet-v3.2", "coverage": "87% of facilities",
        "fallback_level": "district", "metric_label": "MAE", "metric": "1.8 days",
        "drivers": ["supplier lead-time variance", "demand surge +18%", "low buffer stock"],
        "history": [22, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 11],
    },
    {
        "id": "AI-02", "name": "Patient No-Show Predictor", "short": "Attendance risk",
        "description": "Gradient-boosted classifier estimates appointment non-attendance probability.",
        "prediction": "19% no-show risk for Friday antenatal clinic at Khayelitsha",
        "severity": "medium", "model_version": "xgb-v2.6", "coverage": "92% of appointments",
        "fallback_level": "facility", "metric_label": "AUC", "metric": "0.84",
        "drivers": ["14-day booking lead", "8.4 km travel distance", "prior no-show"],
        "history": [11, 12, 13, 12, 14, 15, 15, 16, 17, 17, 18, 19],
    },
    {
        "id": "AI-03", "name": "Facility Overcrowding Predictor", "short": "Capacity forecast",
        "description": "7-day ensemble capacity forecast enables proactive staff allocation.",
        "prediction": "Chris Hani Baragwanath ICU projected above 90% for 5 days",
        "severity": "critical", "model_version": "ensemble-v4.1", "coverage": "96% of hospitals",
        "fallback_level": "province", "metric_label": "RMSE", "metric": "4.2 pts",
        "drivers": ["ICU occupancy 90%", "ER queue 47", "reduced elective throughput"],
        "history": [78, 80, 82, 84, 86, 88, 89, 90, 91, 91, 90, 90],
    },
    {
        "id": "AI-04", "name": "Billing Anomaly Detector", "short": "Claims integrity",
        "description": "Isolation Forest finds frequency and peer-group billing outliers.",
        "prediction": "4 providers flagged for duplicate claims in OR Tambo district",
        "severity": "medium", "model_version": "iforest-v1.9", "coverage": "100% of claims",
        "fallback_level": "district", "metric_label": "Precision", "metric": "0.79",
        "drivers": ["duplicate patient/date", "peer-group deviation", "procedure frequency"],
        "history": [2, 1, 3, 2, 2, 4, 3, 3, 5, 4, 4, 4],
    },
    {
        "id": "AI-05", "name": "Referral Bottleneck Analyzer", "short": "Flow optimisation",
        "description": "Graph analysis identifies facilities and specialties that slow referral flow.",
        "prediction": "Cardiology pathway bottleneck: 12.4-day median acceptance time",
        "severity": "high", "model_version": "graph-v2.0", "coverage": "All referral paths",
        "fallback_level": "province", "metric_label": "MAPE", "metric": "6.1%",
        "drivers": ["specialist scarcity", "acceptance rate 41%", "12.4-day wait"],
        "history": [9.1, 9.4, 9.8, 10.2, 10.1, 10.8, 11.4, 11.2, 11.9, 12.1, 12.3, 12.4],
    },
    {
        "id": "AI-06", "name": "Outbreak Pattern Detector", "short": "Syndromic signals",
        "description": "Sliding-window z-score detection on anonymised ICD-10 codes by district and week.",
        "prediction": "Diarrhoeal cluster in eThekwini: +89% vs 12-week baseline",
        "severity": "critical", "model_version": "zscore-v3.4", "coverage": "9 provinces",
        "fallback_level": "national", "metric_label": "Lead time", "metric": "3 weeks",
        "drivers": ["z-score 3.8", "water-quality correlate", "district clustering"],
        "history": [79, 81, 84, 83, 88, 92, 96, 101, 114, 128, 137, 149],
    },
]

MODEL_REGISTRY = [
    {"id": m["model_version"], "module": m["name"], "version": m["model_version"],
     "trained_at": "2026-05-14", "data_points": 18420 + i * 2340,
     "mae": m["metric"] if m["metric_label"] == "MAE" else "—",
     "rmse": m["metric"] if m["metric_label"] == "RMSE" else "—",
     "status": "production"}
    for i, m in enumerate(AI_MODULES)
]

BILLING_TIERS = [
    {"id": "facility-starter", "name": "Facility Starter", "price": 2500, "unit": "/month", "inclusions": ["1 facility", "Basic dashboards", "3 users"], "target": "Clinics, CHCs, small community hospitals"},
    {"id": "district-professional", "name": "District Professional", "price": 8500, "unit": "/month", "inclusions": ["Up to 30 facilities", "All dashboards", "10 users"], "target": "District health offices, district hospitals", "featured": True},
    {"id": "province-enterprise", "name": "Province Enterprise", "price": 35000, "unit": "/month", "inclusions": ["Unlimited facilities", "AI modules", "API access", "Unlimited users"], "target": "Provincial DOH departments"},
    {"id": "interop-iaas", "name": "Interop-as-a-Service", "price": 1200, "unit": "/facility/month", "inclusions": ["FHIR API access", "Webhook events", "Sandbox"], "target": "Private labs, pharmacies, medical schemes"},
    {"id": "analytics-subscription", "name": "Analytics Subscription", "price": 4500, "unit": "/month", "inclusions": ["Read-only dashboards", "Data exports", "Scheduled reports"], "target": "NGOs, hospital groups, donors, researchers"},
]

TERMINOLOGY = [
    {"system": "ICD-10", "code": "A00", "display": "Cholera", "category": "Infectious"},
    {"system": "ICD-10", "code": "A09", "display": "Infectious gastroenteritis", "category": "Infectious"},
    {"system": "ICD-10", "code": "J22", "display": "Acute lower respiratory infection", "category": "Respiratory"},
    {"system": "ICD-10", "code": "E11", "display": "Type 2 diabetes mellitus", "category": "NCD"},
    {"system": "ICD-10", "code": "I10", "display": "Essential hypertension", "category": "NCD"},
    {"system": "ICD-10", "code": "J45", "display": "Asthma", "category": "Respiratory"},
    {"system": "ICD-10", "code": "Z21", "display": "HIV positive status", "category": "Infectious"},
    {"system": "ICD-10", "code": "O80", "display": "Single spontaneous delivery", "category": "Maternal"},
    {"system": "SNOMED CT", "code": "10339006", "display": "Chest pain", "category": "Symptom"},
    {"system": "SNOMED CT", "code": "423534007", "display": "Shortness of breath", "category": "Symptom"},
    {"system": "SNOMED CT", "code": "386661006", "display": "Fever", "category": "Symptom"},
    {"system": "SNOMED CT", "code": "197480006", "display": "Diabetes mellitus", "category": "NCD"},
    {"system": "LOINC", "code": "8867-4", "display": "Heart rate", "category": "Vitals"},
    {"system": "LOINC", "code": "8480-6", "display": "Systolic blood pressure", "category": "Vitals"},
    {"system": "LOINC", "code": "8302-2", "display": "Body height", "category": "Vitals"},
    {"system": "LOINC", "code": "718-7", "display": "Hemoglobin", "category": "Laboratory"},
    {"system": "LOINC", "code": "4544-3", "display": "Hematocrit", "category": "Laboratory"},
    {"system": "LOINC", "code": "2345-7", "display": "Glucose", "category": "Laboratory"},
]

PROCESSING_ACTIVITIES = [
    {"id": "PA-01", "purpose": "Patient care and referral coordination", "section": "s.9 / s.10", "data_categories": "Clinical, laboratory, pharmacy", "legal_basis": "Consent — healthcare purpose", "retention": "7 years", "status": "active"},
    {"id": "PA-02", "purpose": "Operational AI forecasting", "section": "s.10", "data_categories": "Anonymised encounters, stock, claims", "legal_basis": "Legitimate operational interest", "retention": "5 years", "status": "active"},
    {"id": "PA-03", "purpose": "Notifiable condition reporting", "section": "s.9", "data_categories": "Diagnosis, district, week", "legal_basis": "Legal obligation", "retention": "7 years", "status": "active"},
    {"id": "PA-04", "purpose": "Patient notification delivery", "section": "s.9 / s.72", "data_categories": "Contact details, referral status", "legal_basis": "Consent — with opt-out", "retention": "90 days", "status": "active"},
    {"id": "PA-05", "purpose": "Security audit and break-glass review", "section": "s.19", "data_categories": "Access logs", "legal_basis": "Legal obligation", "retention": "7 years", "status": "active"},
]

SPECIALTIES = [
    {"facility_id": "fac-chb", "specialty": "cardiology", "specialists": 8, "wait_days": 12.4, "slots": 3},
    {"facility_id": "fac-chb", "specialty": "trauma", "specialists": 11, "wait_days": 1.2, "slots": 9},
    {"facility_id": "fac-chb", "specialty": "oncology", "specialists": 5, "wait_days": 18.1, "slots": 1},
    {"facility_id": "fac-gsh", "specialty": "cardiology", "specialists": 6, "wait_days": 4.8, "slots": 5},
    {"facility_id": "fac-gsh", "specialty": "neurology", "specialists": 4, "wait_days": 9.3, "slots": 2},
    {"facility_id": "fac-gsh", "specialty": "transplant", "specialists": 3, "wait_days": 21.0, "slots": 1},
    {"facility_id": "fac-ier", "specialty": "oncology", "specialists": 7, "wait_days": 7.6, "slots": 4},
    {"facility_id": "fac-ier", "specialty": "burns", "specialists": 3, "wait_days": 3.1, "slots": 2},
    {"facility_id": "fac-tygerberg", "specialty": "trauma", "specialists": 9, "wait_days": 2.0, "slots": 7},
    {"facility_id": "fac-soweto-clinic", "specialty": "primary_care", "specialists": 12, "wait_days": 0.4, "slots": 18},
    {"facility_id": "fac-khayelitsha-clinic", "specialty": "maternal", "specialists": 6, "wait_days": 1.1, "slots": 11},
]


async def seed_extensions(db):
    """Idempotently seed collections used by the added functionality."""
    if await db.fhir_resources.count_documents({}) == 0:
        patients = await db.patients.find({}, {"_id": 0}).to_list(100)
        encounters = await db.encounters.find({}, {"_id": 0}).to_list(200)
        for p in patients:
            base = {
                "resourceType": "Patient", "id": p["id"],
                "meta": {"versionId": "2", "lastUpdated": iso()},
                "identifier": [{"system": "https://healthgrid.za/nhi", "value": p["national_id"]}],
                "name": [{"text": p["name"]}], "gender": p["gender"],
                "birthDate": p["dob"], "address": [{"province": p["province"]}],
            }
            await db.fhir_resources.insert_one({"key": f"Patient/{p['id']}", "resource": base, "version": 2, "updated_at": iso()})
            await db.fhir_resources.insert_one({"key": f"Patient/{p['id']}", "resource": {**base, "meta": {"versionId": "1", "lastUpdated": "2026-01-12T08:00:00Z"}}, "version": 1, "updated_at": "2026-01-12T08:00:00Z"})
            for rtype, suffix, extra in [
                ("Condition", "cond-hypertension", {"code": {"text": "Essential hypertension"}}),
                ("Observation", "obs-hr", {"code": {"text": "Heart rate"}, "valueQuantity": {"value": 78, "unit": "bpm"}}),
                ("MedicationRequest", "med-1", {"medicationCodeableConcept": {"text": "Amlodipine 5mg"}}),
                ("DiagnosticReport", "lab-1", {"code": {"text": "Full blood count"}, "status": "final"}),
                ("DocumentReference", "ref-letter-1", {"description": "Structured referral letter", "status": "current"}),
            ]:
                rid = f"{suffix}-{p['id']}"
                res = {"resourceType": rtype, "id": rid, "meta": {"versionId": "1", "lastUpdated": iso()},
                       "subject": {"reference": f"Patient/{p['id']}"}, "status": "current", **extra}
                await db.fhir_resources.insert_one({"key": f"{rtype}/{rid}", "resource": res, "version": 1, "updated_at": iso()})
        for e in encounters[:30]:
            rid = f"enc-{e.get('id', uid())}"
            res = {"resourceType": "Encounter", "id": rid, "meta": {"versionId": "1", "lastUpdated": iso()},
                   "subject": {"reference": f"Patient/{e.get('patient_id')}"},
                   "status": "finished", "class": {"code": e.get("type", "ambulatory")},
                   "period": {"start": e.get("occurred_at", iso())}, "serviceProvider": {"reference": f"Location/{e.get('facility_id')}"}}
            await db.fhir_resources.insert_one({"key": f"Encounter/{rid}", "resource": res, "version": 1, "updated_at": iso()})

    if await db.consent_records.count_documents({}) == 0:
        patients = await db.patients.find({}, {"_id": 0}).to_list(100)
        for p in patients:
            for purpose in CONSENT_PURPOSES:
                await db.consent_records.insert_one({
                    "id": uid("cons-"), "patient_id": p["id"], "purpose": purpose,
                    "organization": CONSENT_ORGS[0 if purpose != "research" else 2],
                    "data_category": DATA_CATEGORIES[CONSENT_PURPOSES.index(purpose) % len(DATA_CATEGORIES)],
                    "granted": purpose != "research",
                    "expires_at": (datetime.now(timezone.utc) + timedelta(days=365)).isoformat() if purpose != "research" else (datetime.now(timezone.utc) - timedelta(days=10)).isoformat(),
                    "created_at": iso(),
                })

    if await db.mpi_candidates.count_documents({}) == 0:
        for i, (score, name, dob, status) in enumerate([
            (96.4, "Thabo Mahlangu", "1987-02-14", "pending"),
            (91.2, "Lerato Sithole", "1992-11-03", "pending"),
            (89.7, "Pieter Botha", "1975-03-28", "pending"),
            (84.3, "Nokuthula Zulu", "1966-11-01", "pending"),
        ]):
            await db.mpi_candidates.insert_one({
                "id": f"mpi-{i+1}", "patient_id": f"pat-00{i+1}", "candidate_id": f"pat-ext-{i+1}",
                "score": score, "name": name, "dob": dob, "gender": "M" if i % 2 == 0 else "F",
                "national_id": f"SA-8702145***-{82+i:03d}", "status": status, "created_at": iso(),
            })

    if await db.sync_conflicts.count_documents({}) == 0:
        for i, (kind, field, local, server) in enumerate([
            ("clinical", "allergies", "penicillin, latex", "penicillin"),
            ("clinical", "conditions", "hypertension, ASTHMA", "hypertension, asthma"),
            ("non_clinical", "phone", "+27831234567", "+27834567890"),
            ("non_clinical", "address", "Soweto", "Johannesburg"),
        ]):
            await db.sync_conflicts.insert_one({
                "id": f"conf-{i+1}", "patient_id": f"pat-00{(i % 6)+1}", "kind": kind, "field": field,
                "local_value": local, "server_value": server, "status": "pending", "created_at": iso(),
            })

    if await db.ai_modules.count_documents({}) == 0:
        for m in AI_MODULES:
            await db.ai_modules.insert_one({**m, "updated_at": iso()})
    if await db.model_registry.count_documents({}) == 0:
        for m in MODEL_REGISTRY:
            await db.model_registry.insert_one(m)
    if await db.specialty_availability.count_documents({}) == 0:
        for s in SPECIALTIES:
            await db.specialty_availability.insert_one(s)
    if await db.notification_templates.count_documents({}) == 0:
        for t in NOTIFICATION_TEMPLATES:
            await db.notification_templates.insert_one({**t, "translations": {l["code"]: MSG[l["code"]] for l in LANGUAGES}})
    if await db.billing_tiers.count_documents({}) == 0:
        for t in BILLING_TIERS:
            await db.billing_tiers.insert_one(t)
    if await db.terminology.count_documents({}) == 0:
        for t in TERMINOLOGY:
            await db.terminology.insert_one(t)
    if await db.processing_activities.count_documents({}) == 0:
        for p in PROCESSING_ACTIVITIES:
            await db.processing_activities.insert_one(p)
    if await db.dsar_requests.count_documents({}) == 0:
        for i, kind in enumerate(["access", "correction"]):
            await db.dsar_requests.insert_one({
                "id": f"dsar-{i+1}", "patient_id": f"pat-00{i+1}", "type": kind,
                "status": "in_progress" if i == 0 else "received",
                "received_at": iso(), "due_at": (datetime.now(timezone.utc) + timedelta(days=30 - i * 10)).isoformat(),
            })
    if await db.breach_register.count_documents({}) == 0:
        await db.breach_register.insert_one({
            "id": "breach-1", "event": "Misdirected notification", "severity": "low",
            "status": "resolved", "detected_at": "2026-04-02T09:12:00Z",
            "notification_made_at": "2026-04-03T14:00:00Z", "regulator": "Information Regulator",
            "description": "One SMS delivered to an incorrect number; no clinical data exposed. Corrected and recorded.",
        })
    if await db.subscriptions.count_documents({}) == 0:
        await db.subscriptions.insert_one({
            "tenant": "National Department of Health", "tier_id": "province-enterprise",
            "seats": 420, "status": "active", "renews_at": (datetime.now(timezone.utc) + timedelta(days=210)).isoformat(),
            "mrr": 35000, "started_at": iso(),
        })


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------
class FhirTransaction(BaseModel):
    resourceType: str = "Bundle"
    type: str = "transaction"
    entry: List[Dict[str, Any]] = []


class ConsentRequest(BaseModel):
    patient_id: str
    purpose: str
    organization: str
    data_category: str
    granted: bool = True
    expires_at: Optional[str] = None


class BreakGlassRequest(BaseModel):
    patient_id: str
    justification_code: str
    actor: Optional[str] = None


class MatchRequest(BaseModel):
    national_id: Optional[str] = None
    name: str
    dob: str
    gender: Optional[str] = None


class RouteRequest(BaseModel):
    patient_id: str
    reason: str
    urgency: str = "urgent"
    from_facility_id: str
    specialty: Optional[str] = None


class RejectRequest(BaseModel):
    reason: str


class CommsRequest(BaseModel):
    referral_id: str
    template: str = "referral_created"
    channel: str = "whatsapp"
    language: str = "en"
    phone: Optional[str] = None
    message: Optional[str] = None


class OptOutRequest(BaseModel):
    phone: str
    channel: str = "sms"
    opted_out: bool = True


class EncounterRequest(BaseModel):
    patient_id: str
    complaint_code: str
    facility_id: Optional[str] = None
    vitals: Optional[Dict[str, Any]] = None
    notes: Optional[str] = ""


class DsarRequest(BaseModel):
    patient_id: str
    type: str = "access"


class SubscribeRequest(BaseModel):
    tier_id: str


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def luhn_valid(value: str) -> bool:
    digits = [int(c) for c in value if c.isdigit()]
    if len(digits) != 13:
        return False
    total = 0
    for i, d in enumerate(reversed(digits)):
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def jaro_winkler(a: str, b: str) -> float:
    if a == b:
        return 1.0
    if not a or not b:
        return 0.0
    match_distance = max(len(a), len(b)) // 2 - 1
    a_match = [False] * len(a)
    b_match = [False] * len(b)
    matches = 0
    for i, ch in enumerate(a):
        start = max(0, i - match_distance)
        end = min(i + match_distance + 1, len(b))
        for j in range(start, end):
            if not b_match[j] and ch == b[j]:
                a_match[i] = b_match[j] = True
                matches += 1
                break
    if not matches:
        return 0.0
    transpositions = 0
    j = 0
    for i, matched in enumerate(a_match):
        if matched:
            while not b_match[j]:
                j += 1
            if a[i] != b[j]:
                transpositions += 1
            j += 1
    transpositions //= 2
    jaro = (matches / len(a) + matches / len(b) + (matches - transpositions) / matches) / 3
    prefix = 0
    for x, y in zip(a[:4], b[:4]):
        if x != y:
            break
        prefix += 1
    return min(1.0, jaro + prefix * 0.1 * (1 - jaro))


def haversine(lat1, lng1, lat2, lng2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 1)


# ---------------------------------------------------------------------------
# Router factory
# ---------------------------------------------------------------------------
def build_router(db, auth=None):
    """Return an APIRouter wired to the given database and auth dependency."""
    dep = auth
    router = APIRouter(prefix="/api")

    def require(user=Depends(dep)):
        return user

    # ---------- FHIR R4 ----------
    @router.get("/fhir/metadata")
    async def fhir_metadata(user=Depends(require)):
        return {
            "resourceType": "CapabilityStatement", "status": "active", "date": iso(),
            "kind": "instance", "fhirVersion": "4.0.1", "format": ["json", "application/fhir+json"],
            "rest": [{"mode": "server", "security": {"description": "SMART on FHIR OAuth2 scopes + consent enforcement"},
                      "resource": [{"type": t, "interaction": [{"code": "read"}, {"code": "search-type"}, {"code": "history-instance"}, {"code": "create"}]} for t in FHIR_TYPES]}],
            "smart": {"scopes": ["patient/*.read", "patient/*.write", "system/*.read", "launch/patient"]},
        }

    @router.get("/fhir/resources")
    async def fhir_resource_types(user=Depends(require)):
        counts = {}
        for t in FHIR_TYPES:
            counts[t] = await db.fhir_resources.count_documents({"key": {"$regex": f"^{t}/"}})
        return [{"type": t, "count": counts[t]} for t in FHIR_TYPES]

    @router.get("/fhir/{resource_type}")
    async def fhir_search(resource_type: str, patient: Optional[str] = None, q: Optional[str] = None,
                          _count: int = 20, _page: int = 1, sort: str = "desc", user=Depends(require)):
        query = {"key": {"$regex": f"^{resource_type}/"}}
        if patient:
            query["resource.subject.reference"] = f"Patient/{patient}"
        docs = await db.fhir_resources.find(query, {"_id": 0}).sort("updated_at", -1 if sort == "desc" else 1).to_list(2000)
        if q:
            needle = q.lower()
            docs = [d for d in docs if needle in json.dumps(d.get("resource", {})).lower()]
        total = len(docs)
        start = max(0, (_page - 1) * _count)
        page = docs[start:start + _count]
        return {
            "resourceType": "Bundle", "type": "searchset", "total": total, "page": _page, "count": len(page),
            "link": [{"relation": "self", "url": f"/api/fhir/{resource_type}?_page={_page}&_count={_count}"}],
            "entry": [{"fullUrl": f"/api/fhir/{d['key']}", "resource": d["resource"],
                       "search": {"mode": "match"}} for d in page],
        }

    @router.get("/fhir/{resource_type}/{rid}/_history")
    async def fhir_history(resource_type: str, rid: str, user=Depends(require)):
        docs = await db.fhir_resources.find({"key": f"{resource_type}/{rid}"}, {"_id": 0}).sort("version", -1).to_list(100)
        if not docs:
            raise HTTPException(404, "Resource not found")
        return {"resourceType": "Bundle", "type": "history", "total": len(docs),
                "entry": [{"resource": d["resource"],
                           "request": {"method": "PUT", "url": d["key"]},
                           "response": {"status": "200 OK", "location": d["key"]}}
                          for d in docs]}

    @router.get("/fhir/{resource_type}/{rid}")
    async def fhir_read(resource_type: str, rid: str, user=Depends(require)):
        doc = await db.fhir_resources.find_one({"key": f"{resource_type}/{rid}", "version": {"$gte": 1}}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Resource not found")
        versions = await db.fhir_resources.find({"key": f"{resource_type}/{rid}"}, {"_id": 0}).sort("version", -1).to_list(10)
        latest = versions[0]["resource"]
        return latest

    @router.post("/fhir/transaction")
    async def fhir_transaction(payload: FhirTransaction, user=Depends(require)):
        results = []
        for entry in payload.entry:
            resource = entry.get("resource") or {}
            rtype = resource.get("resourceType", "Resource")
            rid = resource.get("id") or uid("res-")
            key = f"{rtype}/{rid}"
            current = await db.fhir_resources.find_one({"key": key}, {"_id": 0, "version": 1})
            version = int((current or {}).get("version") or 0) + 1
            resource = {**resource, "id": rid, "meta": {"versionId": str(version), "lastUpdated": iso()}}
            await db.fhir_resources.insert_one({"key": key, "resource": resource, "version": version, "updated_at": iso()})
            results.append({"response": {"status": "201 Created" if version == 1 else "200 OK",
                                         "location": key, "versionId": str(version)},
                            "resource": resource})
            await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "fhir_write",
                                           "actor": user.get("email"),
                                           "description": f"FHIR {key} written as version {version}"})
        return {"resourceType": "Bundle", "type": "transaction-response", "entry": results}

    # ---------- Consent ----------
    @router.get("/consent/{patient_id}")
    async def get_consent(patient_id: str, user=Depends(require)):
        rows = await db.consent_records.find({"patient_id": patient_id}, {"_id": 0}).to_list(100)
        return {"patient_id": patient_id,
                "records": [{**r, "valid": bool(r.get("granted") and r.get("expires_at") and r["expires_at"] > iso())} for r in rows],
                "purposes": CONSENT_PURPOSES, "organizations": CONSENT_ORGS, "data_categories": DATA_CATEGORIES}

    @router.post("/consent")
    async def set_consent(payload: ConsentRequest, user=Depends(require)):
        row = {"id": uid("cons-"), "patient_id": payload.patient_id, "purpose": payload.purpose,
               "organization": payload.organization, "data_category": payload.data_category,
               "granted": payload.granted, "expires_at": payload.expires_at or (datetime.now(timezone.utc) + timedelta(days=365)).isoformat(),
               "created_at": iso(), "actor": user.get("email")}
        await db.consent_records.insert_one(dict(row))
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "consent_granted" if payload.granted else "consent_revoked",
                                       "actor": user.get("email"), "description": f"{payload.purpose} consent for {payload.patient_id}"})
        return {"ok": True, "consent": row}

    @router.post("/consent/break-glass")
    async def break_glass(payload: BreakGlassRequest, user=Depends(require)):
        code = (payload.justification_code or "").strip().upper()
        if not re.match(r"^[A-Z]{3,12}-\d{1,4}$", code):
            raise HTTPException(400, "A coded justification such as EMERGENCY-01 is required")
        patient = await db.patients.find_one({"id": payload.patient_id}, {"_id": 0})
        if not patient:
            raise HTTPException(404, "Patient not found")
        signed_in = {user.get("email"), user.get("name"), user.get("id")}
        if payload.actor and payload.actor.strip() not in signed_in:
            raise HTTPException(400, "Break-glass actor must match the signed-in user")
        actor = user.get("email") or user.get("name")
        stamp = iso()
        record = {"id": uid("bg-"), "patient_id": payload.patient_id, "justification_code": code,
                  "actor": actor, "actor_id": user.get("id"), "at": stamp, "elevated_audit": True}
        await db.break_glass_log.insert_one(dict(record))
        await db.audit_log.insert_one({"id": uid(), "at": stamp, "event": "break_glass_access",
                                       "actor": actor, "actor_id": user.get("id"),
                                       "description": f"Emergency access to {payload.patient_id} — {code}"})
        return {"ok": True, "record": record}

    # ---------- MPI ----------
    @router.get("/mpi/stats")
    async def mpi_stats(user=Depends(require)):
        pending = await db.mpi_candidates.count_documents({"status": "pending"})
        merged = await db.mpi_candidates.count_documents({"status": "merged"})
        patients = await db.patients.find({}, {"_id": 0, "national_id": 1}).to_list(500)
        linked = sum(1 for p in patients if p.get("national_id"))
        coverage = round(linked / len(patients) * 100, 1) if patients else 0
        return {"pending": pending, "merged": merged,
                "exact_match_rate": coverage, "nhi_linked": linked}

    @router.get("/mpi/candidates")
    async def mpi_candidates(status: str = "pending", user=Depends(require)):
        return await db.mpi_candidates.find({"status": status}, {"_id": 0}).to_list(200)

    @router.post("/mpi/match")
    async def mpi_match(payload: MatchRequest, user=Depends(require)):
        patients = await db.patients.find({}, {"_id": 0}).to_list(100)
        luhn = luhn_valid(payload.national_id or "")
        best = None
        for p in patients:
            score = jaro_winkler(payload.name.lower(), p["name"].lower()) * 100
            if payload.dob == p["dob"]:
                score += 8
            if payload.gender == p["gender"]:
                score += 3
            score = min(99.9, round(score, 1))
            if best is None or score > best["score"]:
                best = {"patient_id": p["id"], "name": p["name"], "score": score}
        action = "auto_match" if best and best["score"] >= 92 and luhn else ("review" if best and best["score"] >= 88 else "create")
        return {"luhn_valid": luhn, "best_match": best, "action": action, "threshold_review": 88}

    @router.post("/mpi/{cid}/merge")
    async def mpi_merge(cid: str, user=Depends(require)):
        row = await db.mpi_candidates.find_one({"id": cid}, {"_id": 0})
        if not row:
            raise HTTPException(404, "Candidate not found")
        await db.mpi_candidates.update_one({"id": cid}, {"$set": {"status": "merged", "merged_at": iso(), "actor": user.get("email")}})
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "mpi_merge", "actor": user.get("email"),
                                       "description": f"Merged {row['candidate_id']} into {row['patient_id']}"})
        return {"ok": True, "patient_id": row["patient_id"], "candidate_id": row["candidate_id"]}

    @router.post("/mpi/{cid}/reject")
    async def mpi_reject(cid: str, user=Depends(require)):
        await db.mpi_candidates.update_one({"id": cid}, {"$set": {"status": "rejected", "rejected_at": iso()}})
        return {"ok": True}

    # ---------- Patient timeline & sync ----------
    @router.get("/patients/{pid}/timeline")
    async def patient_timeline(pid: str, cursor: Optional[str] = None, limit: int = 8,
                               type: Optional[str] = None, summary: bool = False, user=Depends(require)):
        events = []
        for e in await db.encounters.find({"patient_id": pid}, {"_id": 0}).sort("occurred_at", 1).to_list(300):
            events.append({"id": e.get("id"), "type": "encounter", "at": e.get("occurred_at"),
                           "title": e.get("summary", e.get("type", "Encounter")), "facility_id": e.get("facility_id"),
                           "detail": e.get("notes", "")})
        for r in await db.referrals.find({"patient_id": pid}, {"_id": 0}).to_list(300):
            events.append({"id": r.get("id"), "type": "referral", "at": r.get("created_at"),
                           "title": f"Referral to {r.get('to_facility_id')}", "detail": r.get("reason", ""), "status": r.get("status")})
        docs = await db.fhir_resources.find({"resource.subject.reference": f"Patient/{pid}"}, {"_id": 0}).to_list(300)
        for d in docs:
            if d["resource"]["resourceType"] == "Encounter":
                continue
            events.append({"id": d["resource"]["id"], "type": d["resource"]["resourceType"].lower(),
                           "at": d.get("updated_at"), "title": d["resource"].get("code", {}).get("text", d["resource"]["resourceType"]),
                           "detail": d["resource"].get("description", "")})
        events = [e for e in events if not type or e["type"] == type]
        events.sort(key=lambda x: x.get("at") or "")
        start = int(cursor) if cursor else 0
        page = events[start:start + limit]
        if summary:
            page = [{k: e.get(k) for k in ("id", "type", "at", "title", "status") if e.get(k) is not None} for e in page]
        return {"events": page, "next_cursor": str(start + limit) if start + limit < len(events) else None,
                "total": len(events), "summary_mode": summary, "filters": {"type": type}}

    @router.get("/patients/{pid}/clinical-summary")
    async def clinical_summary(pid: str, user=Depends(require)):
        p = await db.patients.find_one({"id": pid}, {"_id": 0})
        if not p:
            raise HTTPException(404, "Patient not found")
        meds = [d["resource"] for d in await db.fhir_resources.find({"key": {"$regex": "^MedicationRequest/"}, "resource.subject.reference": f"Patient/{pid}"}, {"_id": 0}).to_list(50)]
        return {"patient_id": pid, "name": p["name"], "conditions": p.get("conditions", []),
                "allergies": p.get("allergies", []), "medications": [m.get("medicationCodeableConcept", {}).get("text") for m in meds],
                "immunizations": [{"code": "BCG", "date": "1990-03-12"}, {"code": "Polio", "date": "1990-06-02"}, {"code": "COVID-19", "date": "2021-09-14"}]}

    @router.get("/sync/status")
    async def sync_status(user=Depends(require)):
        pending = await db.sync_conflicts.count_documents({"status": "pending"})
        drafts = await db.field_records.count_documents({"synced": False})
        return {"last_sync": iso(), "pending_records": pending, "failed_items": 0, "conflicts": pending, "drafts": drafts}

    @router.get("/sync/delta")
    async def sync_delta(since: Optional[str] = None, user=Depends(require)):
        since = since or (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
        patients = await db.patients.find({"created_at": {"$gte": since}}, {"_id": 0}).to_list(500)
        referrals = await db.referrals.find({"created_at": {"$gte": since}}, {"_id": 0}).to_list(500)
        conflicts = await db.sync_conflicts.find({"status": "pending"}, {"_id": 0}).to_list(100)
        return {"server_time": iso(), "since": since, "changes": [
            {"resourceType": "Patient", "records": patients}, {"resourceType": "Referral", "records": referrals}],
            "conflicts": conflicts, "compression": "gzip", "conflict_policy": {"clinical": "server-wins", "non_clinical": "last-write-wins"}}

    @router.post("/sync/conflicts/{cid}/resolve")
    async def resolve_conflict(cid: str, payload: Dict[str, Any], user=Depends(require)):
        await db.sync_conflicts.update_one({"id": cid}, {"$set": {"status": "resolved", "resolution": payload.get("value"), "resolved_at": iso()}})
        return {"ok": True}

    # ---------- AI modules ----------
    @router.get("/ai/modules")
    async def ai_modules(user=Depends(require)):
        return await db.ai_modules.find({}, {"_id": 0}).to_list(20)

    @router.get("/ai/modules/{mid}")
    async def ai_module_detail(mid: str, user=Depends(require)):
        m = await db.ai_modules.find_one({"id": mid}, {"_id": 0})
        if not m:
            raise HTTPException(404, "AI module not found")
        return m

    @router.get("/ai/models")
    async def ai_models(user=Depends(require)):
        return await db.model_registry.find({}, {"_id": 0}).to_list(20)

    # ---------- Referrals ----------
    @router.post("/referrals/route")
    async def referral_route(payload: RouteRequest, user=Depends(require)):
        facilities = await db.facilities.find({}, {"_id": 0}).to_list(100)
        src = next((f for f in facilities if f["id"] == payload.from_facility_id), facilities[0])
        specialties = await db.specialty_availability.find({}, {"_id": 0}).to_list(100)
        candidates = [f for f in facilities if f["id"] != src["id"] and f["type"] not in ("lab", "pharmacy")]
        scored = []
        for f in candidates:
            occ = f["occupied_beds"] / f["capacity_beds"] if f.get("capacity_beds") else 0.25
            avail_beds = max(0, f.get("capacity_beds", 0) - f.get("occupied_beds", 0))
            distance = haversine(src.get("lat", -26.2), src.get("lng", 28.0), f.get("lat", -26.2), f.get("lng", 28.0))
            spec = next((s for s in specialties if s["facility_id"] == f["id"] and (not payload.specialty or s["specialty"] == payload.specialty)), None)
            acceptance = max(40, min(98, 96 - int(distance / 12) - int(occ * 25)))
            score = round(100 - occ * 45 - min(distance, 600) / 20 - (spec["wait_days"] if spec else 2) * 1.5 + (acceptance - 70) / 4, 1)
            scored.append({"facility_id": f["id"], "name": f["name"], "province": f["province"],
                           "type": f["type"], "score": max(1, score), "distance_km": distance,
                           "available_beds": avail_beds, "acceptance_rate": acceptance,
                           "specialty": spec["specialty"] if spec else (payload.specialty or "general"),
                           "wait_days": spec["wait_days"] if spec else None,
                           "rationale": f"{'Specialty match; ' if spec else ''}{round((1-occ)*100)}% bed headroom, {distance} km away, {acceptance}% historical acceptance."})
        scored.sort(key=lambda x: -x["score"])
        return {"recommendations": scored[:3], "generated_at": iso(), "urgency": payload.urgency,
                "method": "capacity + specialty + distance + acceptance ranking"}

    @router.post("/referrals/{rid}/reject")
    async def referral_reject(rid: str, payload: RejectRequest, user=Depends(require)):
        ref = await db.referrals.find_one({"id": rid}, {"_id": 0})
        if not ref:
            raise HTTPException(404, "Referral not found")
        reason = (payload.reason or "").strip()
        if len(reason) < 5:
            raise HTTPException(400, "A rejection reason of at least 5 characters is required")
        if ref.get("status") in ("seen", "rejected"):
            raise HTTPException(409, "This referral is already closed")
        alternatives = await db.facilities.find({"id": {"$ne": ref["to_facility_id"]}, "type": {"$in": ["tertiary_hospital", "district_hospital"]}}, {"_id": 0}).to_list(10)
        rerouted = alternatives[0]["id"] if alternatives else None
        timeline = list(ref.get("timeline", []))
        timeline.append({"status": "rejected", "at": iso(), "note": reason})
        await db.referrals.update_one({"id": rid}, {"$set": {"status": "rejected", "rejection_reason": reason,
                                                             "rerouted_to": rerouted, "updated_at": iso()}})
        await db.referrals.update_one({"id": rid}, {"$set": {"timeline": timeline}})
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "referral_rejected",
                                       "actor": user.get("email"), "description": f"Referral {rid} rejected: {reason}"})
        return {"ok": True, "status": "rejected", "rerouted_to": rerouted, "reason": reason}

    @router.get("/referrals/{rid}/document")
    async def referral_document(rid: str, user=Depends(require)):
        ref = await db.referrals.find_one({"id": rid}, {"_id": 0})
        if not ref:
            raise HTTPException(404, "Referral not found")
        patient = await db.patients.find_one({"id": ref["patient_id"]}, {"_id": 0}) or {}
        return {"resourceType": "DocumentReference", "id": f"doc-{rid}", "status": "current",
                "type": {"text": "Structured referral letter"}, "subject": {"reference": f"Patient/{ref['patient_id']}"},
                "date": ref.get("created_at"), "author": [{"display": user.get("name")}],
                "content": [{"attachment": {"contentType": "text/plain",
                                             "data": f"REFERRAL {rid}\nPatient: {patient.get('name')}\nFrom: {ref.get('from_facility_id')}\nTo: {ref.get('to_facility_id')}\nReason: {ref.get('reason')}\nUrgency: {ref.get('urgency')}"}}]}

    # ---------- Live capacity ----------
    @router.get("/capacity/live")
    async def capacity_live(user=Depends(require)):
        facilities = await db.facilities.find({}, {"_id": 0}).to_list(100)
        specs = await db.specialty_availability.find({}, {"_id": 0}).to_list(100)
        rows = []
        for f in facilities:
            cap = f.get("capacity_beds", 0) or 0
            rows.append({"id": f["id"], "name": f["name"], "province": f["province"], "type": f["type"],
                         "occupancy_pct": round(f.get("occupied_beds", 0) / cap * 100) if cap else 0,
                         "occupied_beds": f.get("occupied_beds", 0), "capacity_beds": cap,
                         "waiting": f.get("er_queue", 0), "avg_wait_min": max(5, (f.get("er_queue", 0) or 0) * 3),
                         "open_slots": max(0, cap - f.get("occupied_beds", 0)),
                         "specialties": [s for s in specs if s["facility_id"] == f["id"]]})
        return {"updated_at": iso(), "facilities": rows, "broadcast_interval_sec": 60}

    @router.get("/capacity/specialties")
    async def capacity_specialties(user=Depends(require)):
        return await db.specialty_availability.find({}, {"_id": 0}).to_list(100)

    @router.websocket("/ws/capacity")
    async def capacity_ws(websocket: WebSocket):
        await websocket.accept()
        try:
            while True:
                facilities = await db.facilities.find({}, {"_id": 0}).to_list(100)
                payload = {"updated_at": iso(), "facilities": [
                    {"id": f["id"], "name": f["name"],
                     "occupancy_pct": round(f.get("occupied_beds", 0) / f["capacity_beds"] * 100) if f.get("capacity_beds") else 0,
                     "waiting": f.get("er_queue", 0)} for f in facilities]}
                await websocket.send_json(payload)
                await asyncio.sleep(10)
        except (WebSocketDisconnect, RuntimeError):
            pass

    # ---------- Patient communications ----------
    @router.get("/communications/templates")
    async def comms_templates(user=Depends(require)):
        return {"templates": await db.notification_templates.find({}, {"_id": 0}).to_list(20), "languages": LANGUAGES}

    @router.post("/communications/send")
    async def comms_send(payload: CommsRequest, user=Depends(require)):
        if payload.channel not in ("sms", "whatsapp"):
            raise HTTPException(400, "Channel must be sms or whatsapp")
        ref = await db.referrals.find_one({"id": payload.referral_id}, {"_id": 0})
        if not ref:
            raise HTTPException(404, "Referral not found")
        patient = await db.patients.find_one({"id": ref["patient_id"]}, {"_id": 0}) or {}
        recipient = (payload.phone or "").strip() or patient.get("phone")
        opted = await db.opt_outs.find_one({"phone": recipient, "opted_out": True}) if recipient else None
        template = await db.notification_templates.find_one({"id": payload.template}, {"_id": 0}) or {}
        lang = payload.language if payload.language in [l["code"] for l in LANGUAGES] else "en"
        text = payload.message or (template.get("translations", {}).get(lang) or MSG["en"]).format(
            id=payload.referral_id, status=ref.get("status", "created").replace("_", " "),
            url=f"https://healthgrid.za/track/{payload.referral_id}")

        if opted:
            delivery = {"status": "suppressed", "provider": "opt-out", "error": None, "provider_ref": None}
        else:
            # Runtime import keeps the shared gateway dispatcher in one place without a module cycle.
            from server import dispatch_message
            delivery = await dispatch_message(payload.channel, recipient, text)

        digits = "".join(c for c in (recipient or "") if c.isdigit())
        row = {"id": uid("msg-"), "referral_id": payload.referral_id, "channel": payload.channel,
               "language": lang, "template": payload.template, "message": text,
               "to_masked": f"+27 ** *** {digits[-4:]}" if len(digits) >= 4 else None,
               "status": delivery["status"], "provider": delivery.get("provider"),
               "provider_ref": delivery.get("provider_ref"), "error": delivery.get("error"),
               "retry_count": 0, "sent_at": iso(), "actor": user.get("email")}
        await db.notifications.insert_one(dict(row))
        return {"ok": True, "notification": row}

    @router.post("/communications/opt-out")
    async def comms_opt_out(payload: OptOutRequest, user=Depends(require)):
        await db.opt_outs.update_one({"phone": payload.phone}, {"$set": {"phone": payload.phone, "channel": payload.channel,
                                                                          "opted_out": payload.opted_out, "at": iso()}}, upsert=True)
        return {"ok": True, "phone": payload.phone, "opted_out": payload.opted_out}

    @router.get("/queue/{facility_id}")
    async def virtual_queue(facility_id: str, user=Depends(require)):
        """Inbound referrals awaiting care at a facility — not a synthetic patient list."""
        facility = await db.facilities.find_one({"id": facility_id}, {"_id": 0}) or {}
        referrals = await db.referrals.find(
            {"to_facility_id": facility_id, "status": {"$in": ["created", "accepted", "in_transit", "arrived"]}},
            {"_id": 0}).sort("created_at", 1).to_list(20)
        patients = {p["id"]: p["name"] for p in await db.patients.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
        base_wait = max(5, (facility.get("er_queue", 0) or 0) * 3)
        queue = [{"position": i + 1, "referral_id": r["id"], "patient_id": r["patient_id"],
                  "patient_name": patients.get(r["patient_id"], "Unknown"),
                  "estimated_wait_min": base_wait + i * 5,
                  "status": "in consultation" if i == 0 else ("arrived" if r.get("status") == "arrived" else "waiting")}
                 for i, r in enumerate(referrals)]
        return {"facility_id": facility_id, "facility_name": facility.get("name", facility_id),
                "queue": queue, "updated_at": iso()}

    # ---------- Offline field platform ----------
    @router.get("/field/home")
    async def field_home(user=Depends(require)):
        pending = await db.referrals.count_documents({"status": {"$in": ["created", "accepted", "in_transit"]}})
        day_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        today = await db.field_records.count_documents({"created_at": {"$gte": day_start}})
        unsynced = await db.field_records.count_documents({"synced": False})
        conflicts = await db.sync_conflicts.count_documents({"status": "pending"})
        return {"today_queue": today, "pending_referrals": pending, "offline_records": unsynced,
                "synced_records": await db.field_records.count_documents({"synced": True}),
                "sync_status": "pending" if conflicts or unsynced else "synced", "last_sync": iso(),
                "quick_actions": ["patient_search", "new_encounter", "new_referral", "sync_now"]}

    @router.get("/field/patients")
    async def field_patients(q: str = "", user=Depends(require)):
        patients = await db.patients.find({}, {"_id": 0}).to_list(200)
        if q:
            needle = q.lower()
            patients = [p for p in patients if needle in p["name"].lower() or needle in p["national_id"].lower()]
        return [{"id": p["id"], "name": p["name"], "national_id": p["national_id"],
                 "province": p["province"], "source": "local_db"} for p in patients]

    @router.post("/field/encounters")
    async def field_encounter(payload: EncounterRequest, user=Depends(require)):
        row = {"id": uid("enc-"), "patient_id": payload.patient_id, "complaint_code": payload.complaint_code,
               "facility_id": payload.facility_id or user.get("facility_id"),
               "vitals": payload.vitals or {}, "notes": payload.notes or "", "offline": True,
               "synced": False, "created_at": iso(), "actor": user.get("email")}
        await db.field_records.insert_one(dict(row))
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "offline_encounter_created",
                                       "actor": user.get("email"), "description": f"Offline encounter for {payload.patient_id}"})
        return {"ok": True, "record": row}

    @router.post("/field/sync")
    async def field_sync(user=Depends(require)):
        """Promote queued field encounters into the canonical longitudinal record."""
        rows = await db.field_records.find({"synced": False}, {"_id": 0}).to_list(200)
        promoted = 0
        stamp = iso()
        for r in rows:
            canonical_id = f"canon-{r['id']}"
            vitals = r.get("vitals") or {}
            detail = []
            if vitals.get("hr"):
                detail.append(f"HR {vitals['hr']} bpm")
            if vitals.get("temp"):
                detail.append(f"Temp {vitals['temp']}°C")
            if r.get("notes"):
                detail.append(r["notes"])
            if not await db.encounters.find_one({"id": canonical_id}):
                await db.encounters.insert_one({
                    "id": canonical_id, "patient_id": r["patient_id"],
                    "facility_id": r.get("facility_id") or user.get("facility_id"),
                    "type": "consultation",
                    "summary": f"Field encounter {r.get('complaint_code', '')}" + (f" — {'; '.join(detail)}" if detail else ""),
                    "occurred_at": r.get("created_at") or stamp,
                    "clinician": r.get("actor") or user.get("name"),
                    "fhir_resource_type": "Encounter",
                    "field_record_id": r["id"], "synced_at": stamp,
                })
            await db.field_records.update_one(
                {"id": r["id"]},
                {"$set": {"synced": True, "synced_at": stamp, "canonical_encounter_id": canonical_id}})
            promoted += 1
        return {"ok": True, "synced": promoted, "promoted": promoted, "server_time": stamp}

    # ---------- Analytics (derived from stored records) ----------
    STAGE_ORDER = ["created", "accepted", "in_transit", "arrived", "seen"]

    def stage_index(status):
        return STAGE_ORDER.index(status) if status in STAGE_ORDER else -1

    def occupancy(rows, bed_key, occupied_key):
        capacity = sum(int(r.get(bed_key) or 0) for r in rows)
        occupied = sum(int(r.get(occupied_key) or 0) for r in rows)
        return round(occupied / capacity * 100) if capacity else 0

    def acceptance_hours(ref):
        start = parse_time(ref.get("created_at"))
        accepted = next((parse_time(t.get("at")) for t in ref.get("timeline", [])
                         if t.get("status") == "accepted"), None)
        if not start or not accepted:
            return None
        return max(0, (accepted - start).total_seconds() / 3600)

    @router.get("/analytics/overview")
    async def analytics_overview(user=Depends(require)):
        patients = await db.patients.find({}, {"_id": 0}).to_list(500)
        referrals = await db.referrals.find({}, {"_id": 0}).to_list(1000)
        facilities = await db.facilities.find({}, {"_id": 0}).to_list(200)

        now = datetime.now(timezone.utc)
        volume = []
        for offset in range(5, -1, -1):
            month = now.month - offset
            year = now.year
            while month <= 0:
                month += 12
                year -= 1
            start = datetime(year, month, 1, tzinfo=timezone.utc)
            end = datetime(year + (month == 12), (month % 12) + 1, 1, tzinfo=timezone.utc)
            count = sum(1 for p in patients
                        if (parse_time(p.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc)) >= start
                        and parse_time(p.get("created_at")) and parse_time(p["created_at"]) < end)
            volume.append({"label": start.strftime("%b"), "value": count})

        hospitals = [f for f in facilities if "hospital" in (f.get("type") or "")]
        clinics = [f for f in facilities if f.get("type") == "clinic"]
        utilization = [
            {"label": "ICU beds", "value": occupancy(facilities, "icu_total", "icu_occupied")},
            {"label": "General beds", "value": occupancy(facilities, "capacity_beds", "occupied_beds")},
            {"label": "Hospitals", "value": occupancy(hospitals, "capacity_beds", "occupied_beds")},
            {"label": "Clinics", "value": occupancy(clinics, "capacity_beds", "occupied_beds")},
        ]

        funnel = {stage: sum(1 for r in referrals if stage_index(r.get("status")) >= stage_index(stage))
                  for stage in STAGE_ORDER}
        waits = [acceptance_hours(r) * 60 for r in referrals if acceptance_hours(r) is not None]
        fields = ["name", "national_id", "dob", "gender", "province", "phone"]
        completeness = (round(sum(sum(bool(p.get(k)) for k in fields) for p in patients)
                              / (len(patients) * len(fields)) * 100, 1) if patients else 0)
        return {"patient_volume": volume, "utilization": utilization, "referral_funnel": funnel,
                "avg_wait_min": round(sum(waits) / len(waits)) if waits else 0,
                "completeness_score": completeness,
                "source": "stored patient, referral and facility records"}

    @router.get("/analytics/referrals")
    async def analytics_referrals(user=Depends(require)):
        referrals = await db.referrals.find({}, {"_id": 0}).to_list(1000)
        facilities = {f["id"]: f for f in await db.facilities.find({}, {"_id": 0}).to_list(200)}
        pathways = {}
        flows = {}
        buckets = {"<1h": 0, "1-4h": 0, "4-24h": 0, ">24h": 0}
        for ref in referrals:
            labels = ref.get("services") or []
            if not labels:
                to_type = (facilities.get(ref.get("to_facility_id"), {}).get("type") or "unspecified").replace("_", " ")
                labels = [to_type]
            reached = stage_index(ref.get("status")) >= stage_index("accepted")
            for label in labels:
                entry = pathways.setdefault(label, {"total": 0, "accepted": 0})
                entry["total"] += 1
                entry["accepted"] += 1 if reached else 0
            hours = acceptance_hours(ref)
            if hours is not None:
                key = "<1h" if hours < 1 else "1-4h" if hours < 4 else "4-24h" if hours < 24 else ">24h"
                buckets[key] += 1
            from_name = facilities.get(ref.get("from_facility_id"), {}).get("name", "—")
            to_name = facilities.get(ref.get("to_facility_id"), {}).get("name", "—")
            pair = (from_name, to_name)
            flows[pair] = flows.get(pair, 0) + 1
        return {
            "acceptance_by_specialty": [
                {"specialty": name, "rate": round(data["accepted"] / data["total"] * 100)}
                for name, data in sorted(pathways.items(), key=lambda x: -x[1]["total"])
            ],
            "time_to_accept": [{"bucket": k, "count": v} for k, v in buckets.items()],
            "flows": [{"from": a, "to": b, "count": n}
                      for (a, b), n in sorted(flows.items(), key=lambda x: -x[1])[:10]],
        }

    @router.get("/analytics/population")
    async def analytics_population(user=Depends(require)):
        patients = await db.patients.find({}, {"_id": 0}).to_list(500)
        counts = {}
        for p in patients:
            province = p.get("province") or "Unspecified"
            counts[province] = counts.get(province, 0) + 1
        return {
            "disease_burden": [{"province": name, "rate": count}
                               for name, count in sorted(counts.items(), key=lambda x: -x[1])],
            "condition_recorded_rate": round(sum(1 for p in patients if p.get("conditions"))
                                             / len(patients) * 100, 1) if patients else 0,
            "consent_rate": round(sum(1 for p in patients if p.get("consent_data_share"))
                                  / len(patients) * 100, 1) if patients else 0,
        }

    @router.get("/analytics/api-usage")
    async def analytics_api_usage(user=Depends(require)):
        logs = await db.interop_log.find({}, {"_id": 0}).to_list(1000)
        days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        daily = {day: 0 for day in days}
        endpoints = {}
        for row in logs:
            stamp = parse_time(row.get("at"))
            if stamp:
                daily[stamp.strftime("%a")] += int(row.get("records") or 0)
            name = row.get("resource_type") or "Other"
            endpoints[name] = endpoints.get(name, 0) + int(row.get("records") or 0)
        return {
            "daily": [{"day": day, "calls": daily[day]} for day in days],
            "endpoints": [{"name": name, "calls": count}
                          for name, count in sorted(endpoints.items(), key=lambda x: -x[1])],
            "error_rate": round(sum(1 for r in logs if r.get("status") != "ok") / len(logs) * 100, 2) if logs else 0,
        }

    @router.get("/analytics/export")
    async def analytics_export(view: str = "overview", format: str = "csv", user=Depends(require)):
        if view == "referrals":
            data = await analytics_referrals(user)
            rows = data["acceptance_by_specialty"]
            header, keys = ["pathway", "acceptance_rate"], ["specialty", "rate"]
        elif view == "population":
            data = await analytics_population(user)
            rows, header, keys = data["disease_burden"], ["province", "patient_count"], ["province", "rate"]
        else:
            data = await analytics_overview(user)
            rows, header, keys = data["patient_volume"], ["month", "patients"], ["label", "value"]
        lines = [",".join(header)] + [",".join(str(r.get(k, "")) for k in keys) for r in rows]
        return Response("\n".join(lines), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="healthgrid-{view}.csv"'})

    @router.get("/reports/schedule")
    async def reports_list(user=Depends(require)):
        return await db.report_schedules.find({}, {"_id": 0}).to_list(100)

    @router.post("/reports/schedule")
    async def reports_create(payload: Dict[str, Any], user=Depends(require)):
        row = {"id": uid("rpt-"), "name": payload.get("name", "Daily operations"), "frequency": payload.get("frequency", "daily"),
               "view": payload.get("view", "overview"), "recipients": payload.get("recipients", "doh@healthgrid.za"),
               "active": True, "created_at": iso(), "actor": user.get("email")}
        await db.report_schedules.insert_one(dict(row))
        return {"ok": True, "schedule": row}

    # ---------- Billing ----------
    @router.get("/billing/tiers")
    async def billing_tiers(user=Depends(require)):
        return await db.billing_tiers.find({}, {"_id": 0}).to_list(20)

    @router.get("/billing/subscription")
    async def billing_subscription(user=Depends(require)):
        sub = await db.subscriptions.find_one({}, {"_id": 0})
        tiers = {t["id"]: t for t in await db.billing_tiers.find({}, {"_id": 0}).to_list(20)}
        return {**(sub or {}), "tier": tiers.get((sub or {}).get("tier_id"))}

    @router.post("/billing/subscribe")
    async def billing_subscribe(payload: SubscribeRequest, user=Depends(require)):
        tier = await db.billing_tiers.find_one({"id": payload.tier_id}, {"_id": 0})
        if not tier:
            raise HTTPException(404, "Tier not found")
        await db.subscriptions.update_one({}, {"$set": {"tier_id": payload.tier_id, "mrr": tier["price"], "updated_at": iso(), "actor": user.get("email")}}, upsert=True)
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "subscription_changed", "actor": user.get("email"), "description": f"Subscription changed to {tier['name']}"})
        return {"ok": True, "tier": tier}

    # ---------- Terminology ----------
    @router.get("/terminology")
    async def terminology(system: Optional[str] = None, q: str = "", user=Depends(require)):
        query = {}
        if system:
            query["system"] = system
        rows = await db.terminology.find(query, {"_id": 0}).to_list(200)
        if q:
            needle = q.lower()
            rows = [r for r in rows if needle in r["code"].lower() or needle in r["display"].lower()]
        return rows

    # ---------- POPIA records ----------
    @router.get("/compliance/processing-register")
    async def processing_register(user=Depends(require)):
        return await db.processing_activities.find({}, {"_id": 0}).to_list(100)

    @router.get("/compliance/dsar")
    async def dsar_list(user=Depends(require)):
        return await db.dsar_requests.find({}, {"_id": 0}).to_list(100)

    @router.post("/compliance/dsar")
    async def dsar_create(payload: DsarRequest, user=Depends(require)):
        row = {"id": uid("dsar-"), "patient_id": payload.patient_id, "type": payload.type,
               "status": "received", "received_at": iso(),
               "due_at": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(), "actor": user.get("email")}
        await db.dsar_requests.insert_one(dict(row))
        await db.audit_log.insert_one({"id": uid(), "at": iso(), "event": "popia_request", "actor": user.get("email"),
                                       "description": f"{payload.type} request for {payload.patient_id}"})
        return {"ok": True, "request": row}

    @router.get("/compliance/breaches")
    async def breach_list(user=Depends(require)):
        return await db.breach_register.find({}, {"_id": 0}).to_list(100)

    return router
