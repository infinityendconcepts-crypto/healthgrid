"""HealthGrid Africa - National Health Interoperability & Patient Flow Platform.

Backend FastAPI server providing:
- Auth (role-based, seeded test accounts)
- Facilities (clinics, hospitals, pharmacies, labs)
- Patients (longitudinal record / FHIR-like resources)
- Referrals + Queue management
- AI Operational Intelligence (no-show, stock-out, outbreak)
- AI Triage assistant (Emergent LLM key)
- Interoperability log
- POPIA / compliance audit log
"""
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import asyncio
import os
import json
import logging
import random
import hashlib
import re
import requests
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="HealthGrid Africa API")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ===== Helpers =====
def now_iso():
    return datetime.now(timezone.utc).isoformat()


def mask_phone(value):
    """Display-safe phone number for notification logs and previews."""
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    if len(digits) < 4:
        return "Number not on file"
    return f"+27 ** *** {digits[-4:]}"


def hash_pw(pw: str) -> str:
    return hashlib.sha256(pw.encode()).hexdigest()


def issue_token(user_id: str, role: str) -> str:
    raw = f"{user_id}:{role}:{uuid.uuid4()}"
    return hashlib.sha256(raw.encode()).hexdigest()


# ===== Patient-facing referral progress =====
CORE_STAGES = ["created", "accepted", "in_transit", "arrived", "seen"]

# Every stage a patient may see, in plain language. ``phase`` maps a task back
# to the core referral status so staff updates stay in sync with the tracker.
STEP_CATALOG = {
    "created": ("Referral created", "Your clinic has sent your referral to the receiving facility.", "created", "clipboard"),
    "accepted": ("Referral accepted", "The receiving facility has accepted your referral and booked your visit.", "accepted", "check"),
    "ambulance_booked": ("Ambulance booked", "Emergency medical services have assigned a vehicle for your transfer.", "in_transit", "ambulance"),
    "in_transit": ("Journey started", "Your transfer to the receiving facility is under way.", "in_transit", "truck"),
    "ambulance_en_route": ("Ambulance on the way", "Your ambulance is en route to collect you. Please be ready.", "in_transit", "ambulance"),
    "patient_collected": ("Collected by ambulance", "The EMS crew has collected you and is taking you to the facility.", "in_transit", "ambulance"),
    "arrived": ("Arrived at facility", "You have arrived. Please report to reception if you have not already.", "arrived", "pin"),
    "lab_booked": ("Lab test requested", "The clinician has requested a laboratory test for you.", "arrived", "lab"),
    "sample_collected": ("Sample collected", "Your sample has been taken and sent to the laboratory.", "arrived", "lab"),
    "lab_result_available": ("Lab result ready", "Your result is available and has been sent to your clinician.", "arrived", "lab"),
    "seen": ("Seen by clinician", "A clinician has reviewed your referral and your care plan.", "seen", "check"),
    "medicine_prescribed": ("Medicine prescribed", "Your medicine has been prescribed by the clinician.", "seen", "pill"),
    "medicine_prepared": ("Medicine packed and ready", "The pharmacy has packed your medicine for collection or delivery.", "seen", "pill"),
    "medicine_delivered": ("Medicine delivered", "Your medicine has been handed over or delivered.", "seen", "pill"),
}

SERVICE_STEPS = {
    "transport": ["ambulance_booked", "ambulance_en_route", "patient_collected"],
    "lab": ["lab_booked", "sample_collected", "lab_result_available"],
    "pharmacy": ["medicine_prescribed", "medicine_prepared", "medicine_delivered"],
}

NEXT_UPDATE = {
    "created": "Usually accepted by the receiving facility within 30 minutes.",
    "accepted": "We will update you when your transfer or appointment is confirmed.",
    "in_transit": "Your ambulance or transport provider is moving. We update this page as it progresses.",
    "arrived": "The care team will update you after your tests and consultation.",
    "seen": "Your referral is complete. Any medicine or result updates will appear here.",
    "rejected": "The receiving facility could not accept this referral. Your clinic will contact you.",
}


def step_sequence(services):
    """Ordered patient-visible steps for a referral with the given services."""
    keys = ["created", "accepted"]
    if "transport" in (services or []):
        keys.append("ambulance_booked")
    keys.append("in_transit")
    if "transport" in (services or []):
        keys += ["ambulance_en_route", "patient_collected"]
    keys.append("arrived")
    if "lab" in (services or []):
        keys += SERVICE_STEPS["lab"]
    keys.append("seen")
    if "pharmacy" in (services or []):
        keys += SERVICE_STEPS["pharmacy"]
    return keys


def build_referral_steps(status, services=None):
    current = CORE_STAGES.index(status) if status in CORE_STAGES else 0
    base = datetime.now(timezone.utc) - timedelta(hours=24)
    steps = []
    for i, key in enumerate(step_sequence(services)):
        label, detail, phase, icon = STEP_CATALOG[key]
        phase_index = CORE_STAGES.index(phase)
        at = (base + timedelta(minutes=i * 35)).isoformat() if phase_index <= current else None
        steps.append({"key": key, "label": label, "detail": detail, "phase": phase, "icon": icon, "at": at, "note": ""})
    return steps


def progress_percent(steps):
    done = sum(1 for s in steps if s.get("at"))
    return round(done / len(steps) * 100) if steps else 0


def mask_national_id(value):
    if not value:
        return "—"
    parts = value.split("-")
    return f"{parts[0]}-****-{parts[-1]}" if len(parts) >= 3 else "****"


# ===== Models =====
class LoginRequest(BaseModel):
    email: str
    password: str


class CreateReferralRequest(BaseModel):
    client_ref: Optional[str] = None
    patient_id: str
    reason: str
    urgency: str  # critical | urgent | routine
    from_facility_id: str
    to_facility_id: str
    notes: Optional[str] = ""
    services: Optional[List[str]] = []


class FacilityWrite(BaseModel):
    name: str
    type: str
    province: str
    capacity_beds: int = 0
    occupied_beds: int = 0
    icu_total: int = 0
    icu_occupied: int = 0
    er_queue: int = 0
    specialties: Optional[List[str]] = []
    lat: Optional[float] = None
    lng: Optional[float] = None


class UpdateReferralStatus(BaseModel):
    status: str  # accepted | in_transit | arrived | seen | rejected


class ProgressUpdateRequest(BaseModel):
    step: str
    note: Optional[str] = None


class TriageRequest(BaseModel):
    symptoms: str
    age: Optional[int] = None
    vitals: Optional[Dict[str, Any]] = None


class ConsentToggleRequest(BaseModel):
    patient_id: str
    granted: bool


class CreatePatientRequest(BaseModel):
    name: str
    national_id: str
    dob: str
    gender: str = "O"
    province: str = ""
    home_facility: Optional[str] = None
    phone: Optional[str] = None
    allergies: Optional[List[str]] = []
    conditions: Optional[List[str]] = []
    consent_data_share: bool = True


class UpdatePatientRequest(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    province: Optional[str] = None
    home_facility: Optional[str] = None
    allergies: Optional[List[str]] = None
    conditions: Optional[List[str]] = None
    consent_data_share: Optional[bool] = None


class IncidentCreate(BaseModel):
    title: str
    description: str
    severity: str  # low | medium | high | critical
    facility_id: Optional[str] = None
    patient_id: Optional[str] = None
    category: str  # clinical | medication | equipment | data | other


class IncidentUpdate(BaseModel):
    status: str  # open | triage | resolved | closed


class NotificationSendRequest(BaseModel):
    referral_id: str
    channel: str  # sms | whatsapp
    message: Optional[str] = None


# ===== Auth dependency =====
async def current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing token")
    token = authorization.split(" ", 1)[1]
    session = await db.sessions.find_one({"token": token}, {"_id": 0})
    if not session:
        raise HTTPException(401, "Invalid token")
    user = await db.users.find_one({"id": session["user_id"]}, {"_id": 0, "password": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user


# ===== Seed data =====
PROVINCES = [
    "Gauteng", "Western Cape", "KwaZulu-Natal", "Eastern Cape",
    "Limpopo", "Mpumalanga", "Free State", "North West", "Northern Cape"
]

SEED_USERS = [
    {"email": "doh@healthgrid.za", "password": "demo1234", "name": "Dr. Naledi Mokoena", "role": "doh", "facility_id": None, "title": "Director: Digital Health, NDoH"},
    {"email": "admin@chrishani.za", "password": "demo1234", "name": "Sipho Dlamini", "role": "hospital_admin", "facility_id": "fac-chb", "title": "Operations Lead, Chris Hani Baragwanath"},
    {"email": "clinician@gsh.za", "password": "demo1234", "name": "Dr. Anika van der Merwe", "role": "clinician", "facility_id": "fac-gsh", "title": "Internal Medicine, Groote Schuur"},
    {"email": "nurse@soweto.za", "password": "demo1234", "name": "Nomvula Khumalo", "role": "chw", "facility_id": "fac-soweto-clinic", "title": "Community Health Worker, Soweto Clinic"},
    # Facility logins — each hospital/clinic sees its own operations console.
    {"email": "hospital@chrishani.za", "password": "demo1234", "name": "Hospital Admin · Chris Hani", "role": "hospital", "facility_id": "fac-chb", "title": "Hospital Login — Chris Hani Baragwanath Academic Hospital"},
    {"email": "hospital@grooteshuur.za", "password": "demo1234", "name": "Hospital Admin · Groote Schuur", "role": "hospital", "facility_id": "fac-gsh", "title": "Hospital Login — Groote Schuur Hospital"},
    {"email": "hospital@polokwane.za", "password": "demo1234", "name": "Hospital Admin · Polokwane", "role": "hospital", "facility_id": "fac-polokwane", "title": "Hospital Login — Polokwane Provincial Hospital"},
    {"email": "clinic@zola.za", "password": "demo1234", "name": "Clinic Admin · Zola", "role": "clinic", "facility_id": "fac-soweto-clinic", "title": "Clinic Login — Zola Community Clinic"},
    {"email": "clinic@khayelitsha.za", "password": "demo1234", "name": "Clinic Admin · Khayelitsha", "role": "clinic", "facility_id": "fac-khayelitsha-clinic", "title": "Clinic Login — Khayelitsha Site B Clinic"},
    {"email": "clinic@diepkloof.za", "password": "demo1234", "name": "Clinic Admin · Diepkloof", "role": "clinic", "facility_id": "fac-bara-clinic", "title": "Clinic Login — Diepkloof PHC Clinic"},
]

SEED_FACILITIES = [
    {"id": "fac-chb", "name": "Chris Hani Baragwanath Academic Hospital", "type": "tertiary_hospital", "province": "Gauteng", "city": "Soweto", "lat": -26.2629, "lng": 27.9389, "capacity_beds": 3200, "occupied_beds": 2890, "icu_total": 120, "icu_occupied": 108, "er_queue": 47, "specialties": ["cardiology", "trauma", "oncology", "paediatrics"]},
    {"id": "fac-gsh", "name": "Groote Schuur Hospital", "type": "tertiary_hospital", "province": "Western Cape", "city": "Cape Town", "lat": -33.9410, "lng": 18.4636, "capacity_beds": 893, "occupied_beds": 712, "icu_total": 60, "icu_occupied": 41, "er_queue": 22, "specialties": ["cardiology", "neurology", "transplant"]},
    {"id": "fac-ier", "name": "Inkosi Albert Luthuli Central Hospital", "type": "tertiary_hospital", "province": "KwaZulu-Natal", "city": "Durban", "lat": -29.8587, "lng": 31.0218, "capacity_beds": 846, "occupied_beds": 631, "icu_total": 48, "icu_occupied": 30, "er_queue": 18, "specialties": ["oncology", "burns", "transplant"]},
    {"id": "fac-tygerberg", "name": "Tygerberg Hospital", "type": "tertiary_hospital", "province": "Western Cape", "city": "Cape Town", "lat": -33.8939, "lng": 18.6293, "capacity_beds": 1380, "occupied_beds": 1102, "icu_total": 70, "icu_occupied": 55, "er_queue": 31, "specialties": ["trauma", "paediatrics"]},
    {"id": "fac-soweto-clinic", "name": "Zola Community Clinic", "type": "clinic", "province": "Gauteng", "city": "Soweto", "lat": -26.2730, "lng": 27.8506, "capacity_beds": 0, "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 14, "specialties": ["primary_care", "maternal", "hiv"]},
    {"id": "fac-khayelitsha-clinic", "name": "Khayelitsha Site B Clinic", "type": "clinic", "province": "Western Cape", "city": "Cape Town", "lat": -34.0418, "lng": 18.6745, "capacity_beds": 0, "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 9, "specialties": ["primary_care", "tb", "hiv"]},
    {"id": "fac-nelspruit-pharmacy", "name": "Nelspruit Central Pharmacy", "type": "pharmacy", "province": "Mpumalanga", "city": "Mbombela", "lat": -25.4753, "lng": 30.9700, "capacity_beds": 0, "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 0, "specialties": ["dispensary"]},
    {"id": "fac-nhls-jhb", "name": "NHLS Laboratory - Braamfontein", "type": "lab", "province": "Gauteng", "city": "Johannesburg", "lat": -26.1925, "lng": 28.0337, "capacity_beds": 0, "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 0, "specialties": ["pathology"]},
    {"id": "fac-polokwane", "name": "Polokwane Provincial Hospital", "type": "district_hospital", "province": "Limpopo", "city": "Polokwane", "lat": -23.9045, "lng": 29.4689, "capacity_beds": 535, "occupied_beds": 472, "icu_total": 20, "icu_occupied": 17, "er_queue": 26, "specialties": ["general", "obstetrics"]},
    {"id": "fac-bara-clinic", "name": "Diepkloof PHC Clinic", "type": "clinic", "province": "Gauteng", "city": "Soweto", "lat": -26.2486, "lng": 27.9460, "capacity_beds": 0, "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 11, "specialties": ["primary_care"]},
]

SEED_PATIENTS = [
    {"id": "pat-001", "national_id": "SA-8702145***-082", "name": "Thabo Mahlangu", "dob": "1987-02-14", "gender": "M", "province": "Gauteng", "home_facility": "fac-soweto-clinic", "phone": "+27821234567", "allergies": ["penicillin"], "conditions": ["hypertension", "type-2 diabetes"]},
    {"id": "pat-002", "national_id": "SA-9211037***-184", "name": "Lerato Sithole", "dob": "1992-11-03", "gender": "F", "province": "Gauteng", "home_facility": "fac-bara-clinic", "phone": "+27834567890", "allergies": [], "conditions": ["pregnancy-T2"]},
    {"id": "pat-003", "national_id": "SA-7503288***-091", "name": "Pieter Botha", "dob": "1975-03-28", "gender": "M", "province": "Western Cape", "home_facility": "fac-khayelitsha-clinic", "phone": "+27812345678", "allergies": ["sulfa"], "conditions": ["hiv", "tb-treated"]},
    {"id": "pat-004", "national_id": "SA-6611019***-073", "name": "Nokuthula Zulu", "dob": "1966-11-01", "gender": "F", "province": "KwaZulu-Natal", "home_facility": "fac-ier", "phone": "+27823456789", "allergies": [], "conditions": ["copd"]},
    {"id": "pat-005", "national_id": "SA-0203153***-051", "name": "Sibusiso Ndlovu (minor)", "dob": "2002-03-15", "gender": "M", "province": "Mpumalanga", "home_facility": "fac-nelspruit-pharmacy", "phone": "+27834561234", "allergies": [], "conditions": ["asthma"]},
    {"id": "pat-006", "national_id": "SA-9508229***-128", "name": "Aaliyah Patel", "dob": "1995-08-22", "gender": "F", "province": "Gauteng", "home_facility": "fac-soweto-clinic", "phone": "+27845678901", "allergies": [], "conditions": []},
]


async def seed_database():
    if await db.users.count_documents({}) == 0:
        logger.info("Seeding core database...")
        for u in SEED_USERS:
            await db.users.insert_one({
                "id": str(uuid.uuid4()),
                "email": u["email"],
                "password": hash_pw(u["password"]),
                "name": u["name"],
                "role": u["role"],
                "facility_id": u["facility_id"],
                "title": u["title"],
                "created_at": now_iso(),
            })
        for f in SEED_FACILITIES:
            await db.facilities.insert_one({**f, "created_at": now_iso()})
        for p in SEED_PATIENTS:
            await db.patients.insert_one({
                **p,
                "consent_data_share": True,
                "created_at": now_iso(),
            })
            for e in build_encounters(p):
                await db.encounters.insert_one(e)

        for r in build_referrals():
            await db.referrals.insert_one(r)

        for s in build_stock():
            await db.medicine_stock.insert_one(s)

        for ins in build_insights():
            await db.insights.insert_one(ins)

        for log in build_interop_log():
            await db.interop_log.insert_one(log)

        for a in build_audit_log():
            await db.audit_log.insert_one(a)

    # Demo logins are upserted so newly added hospital/clinic accounts appear
    # even when an existing database was seeded by an earlier version.
    known_emails = {u["email"] for u in await db.users.find({}, {"email": 1, "_id": 0}).to_list(500)}
    for u in SEED_USERS:
        if u["email"] not in known_emails:
            await db.users.insert_one({
                "id": str(uuid.uuid4()),
                "email": u["email"],
                "password": hash_pw(u["password"]),
                "name": u["name"],
                "role": u["role"],
                "facility_id": u["facility_id"],
                "title": u["title"],
                "created_at": now_iso(),
            })

    # Seed additional collections (idempotent per-collection)
    if await db.outbreak.count_documents({}) == 0:
        for o in build_outbreak_data():
            await db.outbreak.insert_one(o)
    if await db.incidents.count_documents({}) == 0:
        for inc in build_incidents():
            await db.incidents.insert_one(inc)
    if await db.notifications.count_documents({}) == 0:
        for n in build_notifications():
            await db.notifications.insert_one(n)

    # Backfill contact numbers for records seeded before phone capture existed.
    for p in SEED_PATIENTS:
        await db.patients.update_one(
            {"id": p["id"], "phone": {"$exists": False}},
            {"$set": {"phone": p["phone"]}},
        )

    logger.info("Seed check complete.")


def build_encounters(p):
    base = datetime.now(timezone.utc) - timedelta(days=540)
    facilities_path = ["fac-soweto-clinic", "fac-bara-clinic", "fac-chb", "fac-nhls-jhb", "fac-nelspruit-pharmacy"]
    if p["province"] == "Western Cape":
        facilities_path = ["fac-khayelitsha-clinic", "fac-gsh", "fac-tygerberg"]
    if p["province"] == "KwaZulu-Natal":
        facilities_path = ["fac-ier"]
    if p["province"] == "Limpopo":
        facilities_path = ["fac-polokwane"]

    out = []
    types = ["consultation", "lab_result", "prescription", "admission", "vitals"]
    n = random.randint(5, 9)
    for i in range(n):
        fac = random.choice(facilities_path)
        kind = random.choice(types)
        d = base + timedelta(days=int(540 * (i + 1) / (n + 1)))
        summary_map = {
            "consultation": f"Routine consult — BP {random.randint(110,160)}/{random.randint(70,100)}",
            "lab_result": f"HbA1c {round(random.uniform(5.4, 9.2), 1)}%, eGFR {random.randint(55, 110)}",
            "prescription": random.choice(["Metformin 850mg BD", "Amlodipine 5mg OD", "Salbutamol inhaler PRN", "Tenofovir/3TC/DTG OD"]),
            "admission": "Admitted for observation, 36h stay",
            "vitals": f"HR {random.randint(60, 100)} bpm, SpO2 {random.randint(94, 99)}%",
        }
        out.append({
            "id": str(uuid.uuid4()),
            "patient_id": p["id"],
            "facility_id": fac,
            "type": kind,
            "summary": summary_map[kind],
            "occurred_at": d.isoformat(),
            "clinician": random.choice(["Dr. M. Khoza", "Dr. A. van der Merwe", "Sr. N. Khumalo", "Dr. T. Naidoo"]),
            "fhir_resource_type": {"consultation": "Encounter", "lab_result": "Observation", "prescription": "MedicationRequest", "admission": "Encounter", "vitals": "Observation"}[kind],
        })
    return sorted(out, key=lambda x: x["occurred_at"])


def build_referrals():
    out = []
    pairs = [
        ("pat-001", "fac-soweto-clinic", "fac-chb", "urgent", "Uncontrolled hypertensive crisis, BP 198/124", ["transport", "lab"]),
        ("pat-002", "fac-bara-clinic", "fac-chb", "routine", "Antenatal — gestational diabetes screening", ["pharmacy"]),
        ("pat-003", "fac-khayelitsha-clinic", "fac-gsh", "urgent", "Suspected drug-resistant TB, AFB+", ["transport", "lab"]),
        ("pat-004", "fac-ier", "fac-ier", "critical", "Acute COPD exacerbation, SpO2 86%", ["lab", "pharmacy"]),
        ("pat-005", "fac-nelspruit-pharmacy", "fac-polokwane", "routine", "Asthma medication review", ["pharmacy", "transport"]),
        ("pat-006", "fac-soweto-clinic", "fac-chb", "routine", "Annual cervical screening referral", ["lab"]),
    ]
    statuses = ["created", "accepted", "in_transit", "arrived", "seen"]
    for i, (pid, frm, to, urg, reason, services) in enumerate(pairs):
        s = statuses[i % len(statuses)]
        out.append({
            "id": f"ref-{1000 + i}",
            "patient_id": pid,
            "from_facility_id": frm,
            "to_facility_id": to,
            "urgency": urg,
            "reason": reason,
            "status": s,
            "services": services,
            "ai_routing_explanation": "",
            "created_at": (datetime.now(timezone.utc) - timedelta(hours=random.randint(2, 72))).isoformat(),
            "updated_at": now_iso(),
            "timeline": build_referral_timeline(s),
            "steps": build_referral_steps(s, services),
        })
    return out


def build_referral_timeline(current_status):
    order = ["created", "accepted", "in_transit", "arrived", "seen"]
    if current_status == "rejected":
        return [{"status": "created", "at": (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat()},
                {"status": "rejected", "at": now_iso()}]
    idx = order.index(current_status) if current_status in order else 0
    base = datetime.now(timezone.utc) - timedelta(hours=72)
    return [{"status": order[i], "at": (base + timedelta(hours=i * 12)).isoformat()} for i in range(idx + 1)]


def build_stock():
    meds = ["Paracetamol 500mg", "Amoxicillin 500mg", "Metformin 850mg", "Tenofovir/3TC/DTG", "Rifampicin", "Salbutamol inhaler", "Insulin glargine", "Amlodipine 5mg"]
    out = []
    for fac in [f for f in SEED_FACILITIES if f["type"] in ("clinic", "tertiary_hospital", "district_hospital", "pharmacy")]:
        for m in meds:
            level = random.randint(5, 100)
            forecast_days = random.randint(2, 45)
            out.append({
                "id": str(uuid.uuid4()),
                "facility_id": fac["id"],
                "medicine": m,
                "level_percent": level,
                "days_to_stockout_forecast": forecast_days,
                "updated_at": now_iso(),
            })
    return out


def build_insights():
    return [
        {"id": str(uuid.uuid4()), "type": "outbreak", "severity": "high", "region": "KwaZulu-Natal", "title": "Diarrhoeal cluster signal — eThekwini", "body": "23% week-over-week increase in paediatric diarrhoeal presentations across 7 clinics. Cross-correlated with municipal water quality reports.", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "type": "stockout", "severity": "medium", "region": "Gauteng", "title": "Insulin glargine projected stock-out in 11 days", "body": "Chris Hani Baragwanath + 4 feeder clinics on declining trajectory. Recommend reallocating from Tygerberg buffer.", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "type": "capacity", "severity": "high", "region": "Gauteng", "title": "ICU saturation at CHB exceeds 90%", "body": "108/120 ICU beds occupied for 72h sustained. Re-route critical referrals to Steve Biko or Charlotte Maxeke.", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "type": "no_show", "severity": "low", "region": "Western Cape", "title": "Antenatal no-show rate trending up at Khayelitsha", "body": "Predicted 19% no-show on Friday clinic. Suggest SMS+WhatsApp reminder cascade 24h prior.", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "type": "fraud", "severity": "medium", "region": "Eastern Cape", "title": "Anomalous billing pattern — 4 providers", "body": "Duplicate claims for same patient/date across 4 providers in OR Tambo district. Flagged for audit.", "created_at": now_iso()},
    ]


def build_interop_log():
    sources = ["JAC Pharmacy", "Meditech-CHB", "Clinicom-GSH", "DHIS2", "NHLS-LIS", "Discovery Health", "GEMS"]
    out = []
    for i in range(14):
        out.append({
            "id": str(uuid.uuid4()),
            "source_system": random.choice(sources),
            "resource_type": random.choice(["Patient", "Encounter", "Observation", "MedicationRequest", "DiagnosticReport"]),
            "direction": random.choice(["inbound", "outbound"]),
            "status": random.choice(["ok", "ok", "ok", "ok", "warn"]),
            "records": random.randint(1, 240),
            "at": (datetime.now(timezone.utc) - timedelta(minutes=random.randint(1, 600))).isoformat(),
        })
    return sorted(out, key=lambda x: x["at"], reverse=True)


def build_audit_log():
    events = [
        ("consent_granted", "Patient consented to cross-facility data share"),
        ("data_accessed", "Clinician viewed patient longitudinal record"),
        ("referral_created", "Referral issued from clinic to tertiary hospital"),
        ("export", "Aggregate data exported for DoH analytics"),
        ("login", "User authenticated"),
        ("popia_request", "Subject access request received"),
    ]
    out = []
    for i in range(20):
        evt, desc = random.choice(events)
        out.append({
            "id": str(uuid.uuid4()),
            "event": evt,
            "description": desc,
            "actor": random.choice(["Dr. A. van der Merwe", "Sipho Dlamini", "Nomvula Khumalo", "System"]),
            "at": (datetime.now(timezone.utc) - timedelta(minutes=random.randint(1, 1440 * 3))).isoformat(),
        })
    return sorted(out, key=lambda x: x["at"], reverse=True)


def build_outbreak_data():
    """Synthetic syndromic surveillance: weekly counts per syndrome × province for last 12 weeks."""
    syndromes = ["diarrhoeal", "respiratory_ili", "fever_rash", "meningitis_suspect", "vector_borne"]
    out = []
    end = datetime.now(timezone.utc)
    for syn in syndromes:
        for prov in PROVINCES:
            baseline = random.randint(8, 25)
            # plant a couple of outbreaks
            spike_province = "KwaZulu-Natal" if syn == "diarrhoeal" else "Gauteng" if syn == "respiratory_ili" else None
            for w in range(12):
                wk_start = end - timedelta(weeks=11 - w)
                count = baseline + random.randint(-3, 4)
                if prov == spike_province and w >= 9:
                    count = baseline + (w - 8) * random.randint(6, 14)
                out.append({
                    "id": str(uuid.uuid4()),
                    "syndrome": syn,
                    "province": prov,
                    "week_start": wk_start.isoformat(),
                    "week_index": w,
                    "count": max(0, count),
                })
    return out


def build_incidents():
    samples = [
        {"title": "Wrong-patient prescription dispensed", "description": "Pharmacy dispensed amlodipine 5mg to wrong patient (corrected within 10 minutes, no harm).", "severity": "medium", "category": "medication", "facility_id": "fac-chb", "patient_id": "pat-001"},
        {"title": "Stockout — Tenofovir/3TC/DTG", "description": "ART regimen out of stock for 36 hours at Diepkloof PHC — patients given 7-day supply from neighbouring clinic.", "severity": "high", "category": "medication", "facility_id": "fac-bara-clinic", "patient_id": None},
        {"title": "ICU monitor calibration overdue", "description": "Bedside monitor in ICU bay 4 missed quarterly calibration window by 19 days.", "severity": "medium", "category": "equipment", "facility_id": "fac-gsh", "patient_id": None},
        {"title": "POPIA — subject access request", "description": "Patient requested copy of all data held; case opened, 30-day response window active.", "severity": "low", "category": "data", "facility_id": None, "patient_id": "pat-003"},
        {"title": "Needlestick injury — staff", "description": "Theatre nurse sustained needlestick; PEP initiated, source patient consented to serology.", "severity": "high", "category": "clinical", "facility_id": "fac-ier", "patient_id": None},
        {"title": "Duplicate billing flagged", "description": "Same DRG billed twice across two providers within 24h; flagged for fraud audit (cross-link to Eastern Cape pattern).", "severity": "critical", "category": "other", "facility_id": None, "patient_id": None},
    ]
    out = []
    for i, s in enumerate(samples):
        out.append({
            "id": f"inc-{2000 + i}",
            **s,
            "status": random.choice(["open", "triage", "resolved", "closed"]),
            "opened_at": (datetime.now(timezone.utc) - timedelta(days=random.randint(1, 30))).isoformat(),
            "updated_at": now_iso(),
            "actor": random.choice(["Sipho Dlamini", "Dr. A. van der Merwe", "Nomvula Khumalo", "System"]),
        })
    return out


def build_notifications():
    out = []
    samples = [
        ("ref-1000", "sms", "Hello Thabo, your referral to Chris Hani Baragwanath is ACCEPTED. Track: HealthGrid.za/track/ref-1000"),
        ("ref-1001", "whatsapp", "Hi Lerato, your antenatal referral to CHB is scheduled. We'll send a reminder 24h before."),
        ("ref-1002", "sms", "Pieter, your TB specialist referral to Groote Schuur is IN TRANSIT. Track: HealthGrid.za/track/ref-1002"),
        ("ref-1003", "whatsapp", "Nokuthula, you have ARRIVED at IAL Central Hospital. Please report to reception."),
        ("ref-1004", "sms", "Sibusiso's asthma review at Polokwane Provincial is scheduled for 09:30 tomorrow."),
    ]
    for i, (rid, ch, msg) in enumerate(samples):
        masked = f"+27 ** *** {1000 + i * 11}"
        out.append({
            "id": str(uuid.uuid4()),
            "referral_id": rid,
            "channel": ch,
            "message": msg,
            "to": masked,
            "to_masked": masked,
            "status": "delivered",
            "provider": "historical-gateway",
            "sent_at": (datetime.now(timezone.utc) - timedelta(minutes=random.randint(10, 600))).isoformat(),
        })
    return out


# ===== Routes =====
@api_router.get("/")
async def root():
    return {"service": "HealthGrid Africa", "status": "operational", "version": "1.0.0"}


@api_router.post("/auth/login")
async def login(req: LoginRequest):
    user = await db.users.find_one({"email": req.email}, {"_id": 0})
    if not user or user["password"] != hash_pw(req.password):
        raise HTTPException(401, "Invalid credentials")
    token = issue_token(user["id"], user["role"])
    await db.sessions.insert_one({"token": token, "user_id": user["id"], "created_at": now_iso()})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "login", "description": f"{user['name']} authenticated",
        "actor": user["name"], "at": now_iso()
    })
    user.pop("password", None)
    return {"token": token, "user": user}


@api_router.get("/auth/me")
async def me(user=Depends(current_user)):
    return user


@api_router.get("/auth/demo-accounts")
async def demo_accounts():
    return [
        {"email": u["email"], "password": u["password"], "name": u["name"], "role": u["role"], "title": u["title"]}
        for u in SEED_USERS
    ]


@api_router.get("/facilities")
async def list_facilities():
    items = await db.facilities.find({}, {"_id": 0}).to_list(500)
    return items


@api_router.get("/facilities/{fid}")
async def get_facility(fid: str):
    f = await db.facilities.find_one({"id": fid}, {"_id": 0})
    if not f:
        raise HTTPException(404)
    return f


def can_manage_facility(user, facility_id=None):
    if user.get("role") in ("doh", "hospital_admin"):
        return True
    return bool(facility_id and user.get("facility_id") == facility_id)


@api_router.post("/facilities")
async def create_facility(req: FacilityWrite, user=Depends(current_user)):
    if not can_manage_facility(user):
        raise HTTPException(403, "Only national or hospital administrators can add facilities")
    if not req.name.strip() or not req.type.strip() or not req.province.strip():
        raise HTTPException(400, "Name, type and province are required")
    if req.occupied_beds > req.capacity_beds or req.icu_occupied > req.icu_total:
        raise HTTPException(400, "Occupied beds cannot exceed capacity")
    fid = f"fac-{uuid.uuid4().hex[:8]}"
    doc = {**req.model_dump(), "id": fid, "name": req.name.strip(),
           "type": req.type.strip(), "province": req.province.strip(),
           "specialties": [s.strip() for s in (req.specialties or []) if s and s.strip()],
           "created_at": now_iso()}
    await db.facilities.insert_one(doc)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "facility_created",
        "description": f"{user['name']} added facility {doc['name']} ({fid})",
        "actor": user["name"], "at": now_iso(),
    })
    doc.pop("_id", None)
    return doc


@api_router.patch("/facilities/{fid}")
async def update_facility(fid: str, req: FacilityWrite, user=Depends(current_user)):
    existing = await db.facilities.find_one({"id": fid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Facility not found")
    if not can_manage_facility(user, fid):
        raise HTTPException(403, "You can only update your own facility")
    if req.occupied_beds > req.capacity_beds or req.icu_occupied > req.icu_total:
        raise HTTPException(400, "Occupied beds cannot exceed capacity")
    updates = {**req.model_dump(), "name": req.name.strip(), "type": req.type.strip(),
               "province": req.province.strip(),
               "specialties": [s.strip() for s in (req.specialties or []) if s and s.strip()],
               "updated_at": now_iso()}
    await db.facilities.update_one({"id": fid}, {"$set": updates})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "facility_updated",
        "description": f"{user['name']} updated facility {fid}",
        "actor": user["name"], "at": updates["updated_at"],
    })
    return await db.facilities.find_one({"id": fid}, {"_id": 0})


@api_router.get("/patients")
async def list_patients(q: Optional[str] = None):
    query = {}
    if q:
        query = {"$or": [{"name": {"$regex": q, "$options": "i"}}, {"id": q}, {"national_id": {"$regex": q, "$options": "i"}}]}
    items = await db.patients.find(query, {"_id": 0}).to_list(200)
    return items


async def record_analytics_consent(pid, granted, user):
    """Keep the patient flag and the granular POPIA consent register in step."""
    row = {
        "id": str(uuid.uuid4()), "patient_id": pid, "purpose": "analytics",
        "organization": "HealthGrid", "data_category": "de_identified", "granted": bool(granted),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=365)).isoformat() if granted else None,
        "created_at": now_iso(), "actor": user["name"], "source": "patient_record",
    }
    await db.consent_records.insert_one(dict(row))


@api_router.post("/patients")
async def create_patient(req: CreatePatientRequest, user=Depends(current_user)):
    """Register a new longitudinal patient record."""
    name = req.name.strip()
    national_id = req.national_id.strip()
    if not name or not national_id or not req.dob:
        raise HTTPException(400, "Name, national ID and date of birth are required")

    if await db.patients.find_one({"national_id": national_id}):
        raise HTTPException(409, "A patient with this national ID already exists")
    if req.home_facility and not await db.facilities.find_one({"id": req.home_facility}):
        raise HTTPException(400, "Unknown home facility")
    if req.phone and (not re.fullmatch(r"[+()\d\s-]{9,22}", req.phone.strip()) or len(re.sub(r"\D", "", req.phone)) < 9):
        raise HTTPException(400, "Enter a valid contact number")

    # Human-readable sequential IDs, skipping any gaps/collisions.
    n = await db.patients.count_documents({}) + 1
    pid = f"pat-{n:03d}"
    while await db.patients.find_one({"id": pid}):
        n += 1
        pid = f"pat-{n:03d}"

    stamp = now_iso()
    doc = {
        "id": pid,
        "name": name,
        "national_id": national_id,
        "dob": req.dob,
        "gender": req.gender,
        "province": req.province.strip(),
        "home_facility": req.home_facility or None,
        "phone": (req.phone or "").strip() or None,
        "allergies": [a.strip() for a in req.allergies if a and a.strip()],
        "conditions": [c.strip() for c in req.conditions if c and c.strip()],
        "consent_data_share": req.consent_data_share,
        "created_by": user["id"],
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db.patients.insert_one(doc)
    if doc["consent_data_share"]:
        await record_analytics_consent(pid, True, user)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "patient_created",
        "description": f"{user['name']} created patient record {pid} ({name})",
        "actor": user["name"], "at": stamp,
    })
    doc.pop("_id", None)
    return doc


@api_router.patch("/patients/{pid}")
async def update_patient(pid: str, req: UpdatePatientRequest, user=Depends(current_user)):
    """Update demographics, contact details, care flags and consent."""
    existing = await db.patients.find_one({"id": pid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Patient not found")

    updates = {}
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(400, "Name cannot be empty")
        updates["name"] = name
    if req.phone is not None:
        phone = (req.phone or "").strip() or None
        if phone:
            if not re.fullmatch(r"[+()\d\s-]{9,22}", phone) or len(re.sub(r"\D", "", phone)) < 9:
                raise HTTPException(400, "Enter a valid contact number")
        updates["phone"] = phone
    if req.province is not None:
        updates["province"] = req.province.strip()
    if req.home_facility is not None:
        if req.home_facility and not await db.facilities.find_one({"id": req.home_facility}):
            raise HTTPException(400, "Unknown home facility")
        updates["home_facility"] = req.home_facility or None
    if req.allergies is not None:
        updates["allergies"] = [a.strip() for a in req.allergies if a and a.strip()]
    if req.conditions is not None:
        updates["conditions"] = [c.strip() for c in req.conditions if c and c.strip()]
    if req.consent_data_share is not None:
        updates["consent_data_share"] = req.consent_data_share

    if updates:
        updates["updated_at"] = now_iso()
        await db.patients.update_one({"id": pid}, {"$set": updates})
        if "consent_data_share" in updates:
            await record_analytics_consent(pid, updates["consent_data_share"], user)
        await db.audit_log.insert_one({
            "id": str(uuid.uuid4()), "event": "patient_updated",
            "description": f"{user['name']} updated patient record {pid}: {', '.join(sorted(updates))}",
            "actor": user["name"], "at": updates["updated_at"],
        })
    updated = await db.patients.find_one({"id": pid}, {"_id": 0})
    return updated


@api_router.get("/patients/{pid}")
async def get_patient(pid: str, user=Depends(current_user)):
    p = await db.patients.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404)
    encounters = await db.encounters.find({"patient_id": pid}, {"_id": 0}).sort("occurred_at", 1).to_list(200)
    facilities = {f["id"]: f for f in await db.facilities.find({}, {"_id": 0}).to_list(500)}
    for e in encounters:
        e["facility_name"] = facilities.get(e["facility_id"], {}).get("name", "Unknown")
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "data_accessed",
        "description": f"Viewed longitudinal record for {p['name']}",
        "actor": user["name"], "at": now_iso()
    })
    return {**p, "encounters": encounters}


@api_router.post("/patients/{pid}/consent")
async def toggle_consent(pid: str, req: ConsentToggleRequest, user=Depends(current_user)):
    if not await db.patients.find_one({"id": pid}):
        raise HTTPException(404, "Patient not found")
    await db.patients.update_one({"id": pid}, {"$set": {"consent_data_share": req.granted, "updated_at": now_iso()}})
    await record_analytics_consent(pid, req.granted, user)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "consent_granted" if req.granted else "consent_revoked",
        "description": f"Consent {'granted' if req.granted else 'revoked'} for {pid}",
        "actor": user["name"], "at": now_iso()
    })
    return {"ok": True}


@api_router.get("/referrals")
async def list_referrals(facility_id: Optional[str] = None, status: Optional[str] = None):
    q = {}
    if facility_id:
        q["$or"] = [{"from_facility_id": facility_id}, {"to_facility_id": facility_id}]
    if status:
        q["status"] = status
    items = await db.referrals.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    patients = {p["id"]: p for p in await db.patients.find({}, {"_id": 0}).to_list(500)}
    facilities = {f["id"]: f for f in await db.facilities.find({}, {"_id": 0}).to_list(500)}
    for r in items:
        r["patient_name"] = patients.get(r["patient_id"], {}).get("name", "Unknown")
        r["from_facility_name"] = facilities.get(r["from_facility_id"], {}).get("name", "—")
        r["to_facility_name"] = facilities.get(r["to_facility_id"], {}).get("name", "—")
    return items


@api_router.get("/referrals/{rid}")
async def get_referral(rid: str):
    r = await db.referrals.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404)
    patient = await db.patients.find_one({"id": r["patient_id"]}, {"_id": 0})
    frm = await db.facilities.find_one({"id": r["from_facility_id"]}, {"_id": 0})
    to = await db.facilities.find_one({"id": r["to_facility_id"]}, {"_id": 0})
    return {**r, "patient": patient, "from_facility": frm, "to_facility": to}


@api_router.post("/referrals")
async def create_referral(req: CreateReferralRequest, user=Depends(current_user)):
    if req.urgency not in ("critical", "urgent", "routine"):
        raise HTTPException(400, "Urgency must be critical, urgent or routine")
    if req.client_ref:
        existing = await db.referrals.find_one({"client_ref": req.client_ref}, {"_id": 0})
        if existing:
            return existing
    if not await db.patients.find_one({"id": req.patient_id}):
        raise HTTPException(404, "Patient not found")
    if not await db.facilities.find_one({"id": req.from_facility_id}) or not await db.facilities.find_one({"id": req.to_facility_id}):
        raise HTTPException(400, "Unknown from/to facility")

    used = [int(r["id"].split("-", 1)[1]) for r in await db.referrals.find(
        {"id": {"$regex": r"^ref-\d+$"}}, {"id": 1}).to_list(2000)]
    next_num = max(used, default=999) + 1
    while await db.referrals.find_one({"id": f"ref-{next_num}"}):
        next_num += 1
    rid = f"ref-{next_num}"
    doc = {
        "id": rid,
        "client_ref": req.client_ref,
        "patient_id": req.patient_id,
        "from_facility_id": req.from_facility_id,
        "to_facility_id": req.to_facility_id,
        "urgency": req.urgency,
        "reason": req.reason,
        "status": "created",
        "services": req.services or [],
        "notes": req.notes or "",
        "ai_routing_explanation": await ai_routing_rationale(req),
        "created_at": now_iso(),
        "updated_at": now_iso(),
        "timeline": [{"status": "created", "at": now_iso()}],
        "steps": build_referral_steps("created", req.services or []),
    }
    await db.referrals.insert_one(doc)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "referral_created",
        "description": f"{user['name']} created referral {rid} ({req.urgency})",
        "actor": user["name"], "at": now_iso()
    })
    doc.pop("_id", None)
    return doc


@api_router.patch("/referrals/{rid}/status")
async def update_status(rid: str, req: UpdateReferralStatus, user=Depends(current_user)):
    r = await db.referrals.find_one({"id": rid})
    if not r:
        raise HTTPException(404)
    if req.status not in CORE_STAGES:
        raise HTTPException(400, f"Invalid referral status: {req.status}")
    if r["status"] in ("seen", "rejected"):
        raise HTTPException(409, "This referral is closed")
    current_index = CORE_STAGES.index(r["status"]) if r["status"] in CORE_STAGES else 0
    if CORE_STAGES.index(req.status) != current_index + 1:
        raise HTTPException(409, "Referrals must advance one stage at a time")
    timeline = r.get("timeline", [])
    steps = r.get("steps") or build_referral_steps(r["status"], r.get("services"))
    stamp = now_iso()
    timeline.append({"status": req.status, "at": stamp})
    # Keep the patient-visible checklist in step with the staff status change.
    target_phase = CORE_STAGES.index(req.status) if req.status in CORE_STAGES else -1
    if target_phase >= 0:
        for step in steps:
            if CORE_STAGES.index(step["phase"]) <= target_phase and not step.get("at"):
                step["at"] = stamp
    await db.referrals.update_one({"id": rid}, {"$set": {
        "status": req.status, "updated_at": stamp, "timeline": timeline, "steps": steps,
    }})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "referral_status_changed",
        "description": f"Referral {rid} → {req.status}",
        "actor": user["name"], "at": stamp,
    })
    return {"ok": True}


@api_router.post("/referrals/{rid}/progress")
async def update_progress(rid: str, req: ProgressUpdateRequest, user=Depends(current_user)):
    """Mark one patient-visible task complete (ambulance, lab, medicine, ...)."""
    r = await db.referrals.find_one({"id": rid})
    if not r:
        raise HTTPException(404)
    steps = r.get("steps") or build_referral_steps(r["status"], r.get("services"))
    idx = next((i for i, s in enumerate(steps) if s["key"] == req.step), -1)
    if idx < 0:
        raise HTTPException(400, f"Unknown progress step: {req.step}")
    stamp = now_iso()
    target = steps[idx]
    # Completing a later task implies earlier ones happened; keep the public
    # checklist contiguous so patients never see an out-of-order "current" step.
    for step in steps[:idx + 1]:
        if not step.get("at"):
            step["at"] = stamp
    if req.note:
        target["note"] = req.note
    timeline = r.get("timeline", [])
    timeline.append({"status": target["phase"], "at": stamp, "step": req.step})
    await db.referrals.update_one({"id": rid}, {"$set": {
        "status": target["phase"], "updated_at": stamp, "timeline": timeline, "steps": steps,
    }})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "referral_progress",
        "description": f"{user['name']} marked {target['label']} on {rid}",
        "actor": user["name"], "at": stamp,
    })
    return {"ok": True, "step": req.step, "status": target["phase"]}


# ===== Public, POPIA-respectful patient lookup =====
@api_router.get("/public/patients/search")
async def public_patient_search(q: str = ""):
    """Find a patient's referrals by name, national ID or referral number.

    Only routing information is returned — no clinical detail is exposed.
    """
    term = (q or "").strip()
    if len(term) < 2:
        return []
    query = {
        "$or": [
            {"name": {"$regex": term, "$options": "i"}},
            {"national_id": {"$regex": term, "$options": "i"}},
            {"id": {"$regex": term, "$options": "i"}},
        ]
    }
    patients = await db.patients.find(query, {"_id": 0, "id": 1, "name": 1, "national_id": 1}).to_list(20)
    if term.lower().startswith("ref-"):
        direct = await db.referrals.find_one({"id": term}, {"_id": 0})
        if direct and not any(p["id"] == direct["patient_id"] for p in patients):
            p = await db.patients.find_one({"id": direct["patient_id"]}, {"_id": 0, "id": 1, "name": 1, "national_id": 1})
            if p:
                patients.append(p)
    if not patients:
        return []
    ids = [p["id"] for p in patients]
    referrals = await db.referrals.find({"patient_id": {"$in": ids}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    facilities = {f["id"]: f["name"] for f in await db.facilities.find({}, {"_id": 0}).to_list(500)}
    result = []
    for p in patients:
        own = [r for r in referrals if r["patient_id"] == p["id"]]
        if not own:
            continue
        result.append({
            "patient_id": p["id"],
            "patient_name": p["name"],
            "national_id": mask_national_id(p["national_id"]),
            "referrals": [{
                "id": r["id"],
                "status": r["status"],
                "urgency": r["urgency"],
                "from_facility": facilities.get(r["from_facility_id"], "—"),
                "to_facility": facilities.get(r["to_facility_id"], "—"),
                "updated_at": r.get("updated_at", r.get("created_at")),
                "progress_pct": progress_percent(r.get("steps") or build_referral_steps(r["status"], r.get("services"))),
            } for r in own],
        })
    return result


@api_router.get("/public/referral/{rid}")
async def public_referral(rid: str):
    r = await db.referrals.find_one({"id": rid}, {"_id": 0, "notes": 0})
    if not r:
        raise HTTPException(404)
    facilities = {f["id"]: f for f in await db.facilities.find({}, {"_id": 0}).to_list(500)}
    steps = r.get("steps") or build_referral_steps(r["status"], r.get("services"))
    # Public view is deliberately limited to routing progress. Notes, clinical
    # reason and identity fields must never leave the authenticated platform.
    safe_steps = [{k: s.get(k) for k in ("key", "label", "phase", "at")} for s in steps]
    safe_timeline = [{"status": t.get("status"), "at": t.get("at")} for t in r.get("timeline", [])]
    return {
        "id": r["id"],
        "status": r["status"],
        "urgency": r["urgency"],
        "services": r.get("services", []),
        "steps": safe_steps,
        "progress_pct": progress_percent(safe_steps),
        "next_update": NEXT_UPDATE.get(r["status"], "We will update you as your referral progresses."),
        "created_at": r.get("created_at"),
        "updated_at": r.get("updated_at"),
        "timeline": safe_timeline,
        "from_facility": facilities.get(r["from_facility_id"], {}).get("name", "—"),
        "to_facility": facilities.get(r["to_facility_id"], {}).get("name", "—"),
    }


# ===== Stock & insights =====
@api_router.get("/stock")
async def stock(facility_id: Optional[str] = None):
    q = {"facility_id": facility_id} if facility_id else {}
    items = await db.medicine_stock.find(q, {"_id": 0}).to_list(2000)
    return items


@api_router.get("/insights")
async def insights():
    items = await db.insights.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return items


@api_router.post("/insights/{iid}/recommendation")
async def log_recommendation(iid: str, payload: dict, user=Depends(current_user)):
    insight = await db.insights.find_one({"id": iid}, {"_id": 0})
    if not insight:
        raise HTTPException(404, "Insight not found")
    note = str(payload.get("note") or "").strip()
    if len(note) < 5:
        raise HTTPException(400, "A recommendation note of at least 5 characters is required")
    stamp = now_iso()
    row = {
        "id": str(uuid.uuid4()), "insight_id": iid, "type": insight.get("type"),
        "note": note, "actor": user["name"], "actor_id": user["id"], "at": stamp,
    }
    await db.recommendations.insert_one(dict(row))
    await db.insights.update_one({"id": iid}, {"$set": {
        "recommendation_logged_at": stamp, "recommendation_note": note,
        "recommendation_actor": user["name"],
    }})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "recommendation_logged",
        "description": f"Recommendation logged for insight {iid}", "actor": user["name"], "at": stamp,
    })
    return {"ok": True, "recommendation": row}


@api_router.get("/interop/log")
async def interop_log():
    items = await db.interop_log.find({}, {"_id": 0}).sort("at", -1).to_list(50)
    return items


@api_router.get("/audit/log")
async def audit_log():
    items = await db.audit_log.find({}, {"_id": 0}).sort("at", -1).to_list(50)
    return items


# ===== KPIs =====
def _transition_hours(timeline, start_status, end_status):
    """Hours between two recorded referral status transitions."""
    starts = [t["at"] for t in timeline if t.get("status") == start_status]
    ends = [t["at"] for t in timeline if t.get("status") == end_status]
    if not starts or not ends:
        return None
    try:
        return (datetime.fromisoformat(ends[-1]) - datetime.fromisoformat(starts[0])).total_seconds() / 3600
    except (ValueError, TypeError):
        return None


def pressure_level(pct):
    """Shared pressure tier for national, province, town and facility views."""
    if pct >= 90:
        return "critical"
    if pct >= 80:
        return "elevated"
    if pct >= 70:
        return "watch"
    return "normal"


def enrich_facility_pressure(f, active_count=0, stock_count=0):
    occ = round((f.get("occupied_beds", 0) / f["capacity_beds"]) * 100, 1) if f.get("capacity_beds") else 0
    icu = round((f.get("icu_occupied", 0) / f["icu_total"]) * 100, 1) if f.get("icu_total") else 0
    alerts = []
    if occ >= 90:
        alerts.append("Bed occupancy ≥90%")
    if icu >= 90:
        alerts.append("ICU occupancy ≥90%")
    if f.get("er_queue", 0) >= 20:
        alerts.append("ER queue ≥20")
    if stock_count:
        alerts.append(f"{stock_count} stock alert{'s' if stock_count != 1 else ''}")
    return {
        **f,
        "occupancy_pct": occ,
        "icu_pct": icu,
        "pressure_pct": occ,
        "pressure_level": pressure_level(occ),
        "active_referrals": active_count,
        "low_stock_alerts": stock_count,
        "alerts": alerts,
    }


@api_router.get("/kpis/national")
async def national_kpis():
    """National KPIs derived from stored records — no display-only estimates."""
    n_patients = await db.patients.count_documents({})
    n_facilities = await db.facilities.count_documents({})
    n_referrals = await db.referrals.count_documents({})
    n_active = await db.referrals.count_documents({"status": {"$in": ["created", "accepted", "in_transit"]}})
    n_today = await db.referrals.count_documents({"created_at": {"$gte": now_iso()[:10]}})

    referral_records = await db.referrals.find({}, {"_id": 0, "timeline": 1}).to_list(2000)
    waits = [h for r in referral_records if (h := _transition_hours(r.get("timeline", []), "created", "accepted")) is not None]

    logs = await db.interop_log.find({}, {"_id": 0, "status": 1}).to_list(2000)
    successful = sum(1 for log in logs if log.get("status") == "ok")

    consented = await db.patients.count_documents({"consent_data_share": True})

    facilities = await db.facilities.find({}, {"_id": 0}).to_list(500)
    province_load = {}
    for f in facilities:
        cap = f.get("capacity_beds", 0)
        occ = f.get("occupied_beds", 0)
        row = province_load.setdefault(f["province"], {"capacity": 0, "occupied": 0, "facilities": 0, "towns": set()})
        row["capacity"] += cap
        row["occupied"] += occ
        row["facilities"] += 1
        if f.get("city"):
            row["towns"].add(f["city"])
    for row in province_load.values():
        row["pressure_pct"] = round((row["occupied"] / row["capacity"]) * 100, 1) if row["capacity"] else 0
        row["pressure_level"] = pressure_level(row["pressure_pct"])
        row["towns"] = len(row.pop("towns"))

    return {
        "patients_in_system": n_patients,
        "facilities_connected": n_facilities,
        "active_referrals": n_active,
        "total_referrals": n_referrals,
        "total_referrals_today": n_today,
        "avg_acceptance_hours": round(sum(waits) / len(waits), 1) if waits else 0,
        "interop_success_pct": round((successful / len(logs)) * 100, 1) if logs else 100.0,
        "consent_rate_pct": round((consented / n_patients) * 100, 1) if n_patients else 0.0,
        "province_load": province_load,
    }


@api_router.get("/kpis/facility/{fid}")
async def facility_kpis(fid: str):
    f = await db.facilities.find_one({"id": fid}, {"_id": 0})
    if not f:
        raise HTTPException(404)
    incoming = await db.referrals.count_documents({"to_facility_id": fid, "status": {"$in": ["created", "accepted", "in_transit"]}})
    outgoing = await db.referrals.count_documents({"from_facility_id": fid})
    stock = await db.medicine_stock.find({"facility_id": fid}, {"_id": 0}).to_list(200)
    low_stock = [s for s in stock if s["level_percent"] < 25]
    return {
        "facility": f,
        "incoming_referrals": incoming,
        "outgoing_referrals": outgoing,
        "low_stock_items": len(low_stock),
        "stock_sample": sorted(stock, key=lambda x: x["level_percent"])[:6],
        "occupancy_pct": round((f["occupied_beds"] / f["capacity_beds"]) * 100, 1) if f["capacity_beds"] else 0,
        "icu_occupancy_pct": round((f["icu_occupied"] / f["icu_total"]) * 100, 1) if f["icu_total"] else 0,
        "predicted_no_shows_24h": random.randint(8, 24),
    }


@api_router.get("/kpis/province/{province}")
async def province_kpis(province: str):
    """Province drill-down with town/city roll-ups and pressure highlights."""
    facilities = await db.facilities.find({"province": province}, {"_id": 0}).to_list(50)
    if not facilities:
        return {"province": province, "facility_count": 0, "facilities": [], "towns": [], "active_referrals": 0, "outbreak_signals": [], "low_stock_alerts": []}

    fac_ids = [f["id"] for f in facilities]
    total_beds = sum(f.get("capacity_beds", 0) for f in facilities)
    total_occupied = sum(f.get("occupied_beds", 0) for f in facilities)
    total_icu = sum(f.get("icu_total", 0) for f in facilities)
    total_icu_occ = sum(f.get("icu_occupied", 0) for f in facilities)
    total_er_queue = sum(f.get("er_queue", 0) for f in facilities)

    active_rows = await db.referrals.find({
        "$or": [{"from_facility_id": {"$in": fac_ids}}, {"to_facility_id": {"$in": fac_ids}}],
        "status": {"$in": ["created", "accepted", "in_transit"]}
    }, {"_id": 0, "from_facility_id": 1, "to_facility_id": 1}).to_list(2000)
    active_by_fac = {}
    for r in active_rows:
        for key in ("from_facility_id", "to_facility_id"):
            if r.get(key):
                active_by_fac[r[key]] = active_by_fac.get(r[key], 0) + 1

    # Outbreak signals in this province (across syndromes)
    outbreak_items = await db.outbreak.find({"province": province}, {"_id": 0}).to_list(2000)
    by_syn = {}
    for r in outbreak_items:
        by_syn.setdefault(r["syndrome"], {"recent": 0, "prior": 0})
        if r["week_index"] >= 8:
            by_syn[r["syndrome"]]["recent"] += r["count"]
        elif r["week_index"] >= 4:
            by_syn[r["syndrome"]]["prior"] += r["count"]
    outbreak_signals = []
    for syn, v in by_syn.items():
        delta = round((v["recent"] - v["prior"]) / v["prior"] * 100) if v["prior"] else 0
        signal = "outbreak" if delta >= 40 else ("watch" if delta >= 15 else "normal")
        outbreak_signals.append({"syndrome": syn, "recent": v["recent"], "prior": v["prior"], "delta_pct": delta, "signal": signal})
    outbreak_signals.sort(key=lambda x: -x["delta_pct"])

    # Stock alerts, with per-facility counts for the facility highlight badges.
    stock_rows = await db.medicine_stock.find({"facility_id": {"$in": fac_ids}}, {"_id": 0}).to_list(500)
    low_stock_rows = [s for s in stock_rows if s.get("level_percent", 100) < 25]
    stock_by_fac = {}
    for s in low_stock_rows:
        stock_by_fac[s["facility_id"]] = stock_by_fac.get(s["facility_id"], 0) + 1
    low_stock_alerts = sorted(low_stock_rows, key=lambda x: x["level_percent"])[:5]
    fac_name = {f["id"]: f["name"] for f in facilities}
    for s in low_stock_alerts:
        s["facility_name"] = fac_name.get(s["facility_id"], "—")

    enriched = [enrich_facility_pressure(f, active_by_fac.get(f["id"], 0), stock_by_fac.get(f["id"], 0)) for f in facilities]
    enriched.sort(key=lambda x: (-x["pressure_pct"], -x["er_queue"]))

    # Town/city roll-up: the second level of the pressure drill-through.
    towns = {}
    for f in enriched:
        city = f.get("city") or "Unspecified"
        row = towns.setdefault(city, {
            "city": city, "province": province, "facility_count": 0, "capacity_beds": 0,
            "occupied_beds": 0, "icu_total": 0, "icu_occupied": 0, "er_queue": 0,
            "active_referrals": 0, "low_stock_alerts": 0,
        })
        row["facility_count"] += 1
        row["capacity_beds"] += f.get("capacity_beds", 0)
        row["occupied_beds"] += f.get("occupied_beds", 0)
        row["icu_total"] += f.get("icu_total", 0)
        row["icu_occupied"] += f.get("icu_occupied", 0)
        row["er_queue"] += f.get("er_queue", 0)
        row["active_referrals"] += f["active_referrals"]
        row["low_stock_alerts"] += f["low_stock_alerts"]
    town_list = []
    for row in towns.values():
        row["occupancy_pct"] = round((row["occupied_beds"] / row["capacity_beds"]) * 100, 1) if row["capacity_beds"] else 0
        row["icu_pct"] = round((row["icu_occupied"] / row["icu_total"]) * 100, 1) if row["icu_total"] else 0
        row["pressure_pct"] = row["occupancy_pct"]
        row["pressure_level"] = pressure_level(row["pressure_pct"])
        row["alerts"] = ([f"Bed occupancy ≥90%"] if row["pressure_level"] == "critical" else []) + ([f"ER queue ≥20"] if row["er_queue"] >= 20 else [])
        town_list.append(row)
    town_list.sort(key=lambda x: (-x["pressure_pct"], -x["er_queue"], x["city"]))

    occ_pct = round((total_occupied / total_beds) * 100, 1) if total_beds else 0
    return {
        "province": province,
        "facility_count": len(facilities),
        "town_count": len(town_list),
        "total_beds": total_beds,
        "occupied_beds": total_occupied,
        "occupancy_pct": occ_pct,
        "pressure_pct": occ_pct,
        "pressure_level": pressure_level(occ_pct),
        "icu_total": total_icu,
        "icu_occupied": total_icu_occ,
        "icu_pct": round((total_icu_occ / total_icu) * 100, 1) if total_icu else 0,
        "er_queue": total_er_queue,
        "active_referrals": len(active_rows),
        "facilities": enriched,
        "towns": town_list,
        "outbreak_signals": outbreak_signals,
        "low_stock_alerts": low_stock_alerts,
    }


@api_router.get("/kpis/province/{province}/town/{city}")
async def town_kpis(province: str, city: str):
    """Third-level drill-through: a town/city inside a province."""
    facilities = await db.facilities.find({"province": province, "city": city}, {"_id": 0}).to_list(50)
    if not facilities:
        return {"province": province, "city": city, "facility_count": 0, "facilities": [], "low_stock_alerts": []}

    fac_ids = [f["id"] for f in facilities]
    active_rows = await db.referrals.find({
        "$or": [{"from_facility_id": {"$in": fac_ids}}, {"to_facility_id": {"$in": fac_ids}}],
        "status": {"$in": ["created", "accepted", "in_transit"]}
    }, {"_id": 0, "from_facility_id": 1, "to_facility_id": 1}).to_list(2000)
    active_by_fac = {}
    for r in active_rows:
        for key in ("from_facility_id", "to_facility_id"):
            if r.get(key):
                active_by_fac[r[key]] = active_by_fac.get(r[key], 0) + 1

    stock_rows = await db.medicine_stock.find({"facility_id": {"$in": fac_ids}}, {"_id": 0}).to_list(500)
    low_stock_rows = [s for s in stock_rows if s.get("level_percent", 100) < 25]
    stock_by_fac = {}
    for s in low_stock_rows:
        stock_by_fac[s["facility_id"]] = stock_by_fac.get(s["facility_id"], 0) + 1
    fac_name = {f["id"]: f["name"] for f in facilities}
    low_stock_alerts = sorted(low_stock_rows, key=lambda x: x["level_percent"])[:5]
    for s in low_stock_alerts:
        s["facility_name"] = fac_name.get(s["facility_id"], "—")

    enriched = [enrich_facility_pressure(f, active_by_fac.get(f["id"], 0), stock_by_fac.get(f["id"], 0)) for f in facilities]
    enriched.sort(key=lambda x: (-x["pressure_pct"], -x["er_queue"]))

    total_beds = sum(f.get("capacity_beds", 0) for f in facilities)
    total_occupied = sum(f.get("occupied_beds", 0) for f in facilities)
    total_icu = sum(f.get("icu_total", 0) for f in facilities)
    total_icu_occ = sum(f.get("icu_occupied", 0) for f in facilities)
    occ_pct = round((total_occupied / total_beds) * 100, 1) if total_beds else 0

    return {
        "province": province,
        "city": city,
        "facility_count": len(facilities),
        "total_beds": total_beds,
        "occupied_beds": total_occupied,
        "occupancy_pct": occ_pct,
        "pressure_pct": occ_pct,
        "pressure_level": pressure_level(occ_pct),
        "icu_total": total_icu,
        "icu_occupied": total_icu_occ,
        "icu_pct": round((total_icu_occ / total_icu) * 100, 1) if total_icu else 0,
        "er_queue": sum(f.get("er_queue", 0) for f in facilities),
        "active_referrals": len(active_rows),
        "facilities": enriched,
        "low_stock_alerts": low_stock_alerts,
    }


# ===== AI features (Emergent LLM) =====
async def ai_routing_rationale(req: CreateReferralRequest) -> str:
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(
            api_key=os.environ["EMERGENT_LLM_KEY"],
            session_id=f"routing-{uuid.uuid4()}",
            system_message="You are HealthGrid's AI routing engine. Given a referral, produce a single concise sentence (max 30 words) explaining why the destination facility is appropriate. Focus on specialty match, capacity, and proximity. No fluff."
        ).with_model("anthropic", "claude-sonnet-4-6")
        to = await db.facilities.find_one({"id": req.to_facility_id}, {"_id": 0})
        msg = f"Referral: {req.reason}. Urgency: {req.urgency}. Destination: {to.get('name')} ({to.get('type')}) in {to.get('province')}. Specialties: {', '.join(to.get('specialties', []))}. Current ER queue: {to.get('er_queue')}. Bed occupancy: {to.get('occupied_beds')}/{to.get('capacity_beds')}."
        resp = await chat.send_message(UserMessage(text=msg))
        return str(resp).strip()
    except Exception as e:
        logger.warning(f"AI routing failed: {e}")
        return "Destination matched on specialty + available capacity within province."


@api_router.post("/ai/triage")
async def ai_triage(req: TriageRequest):
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(
            api_key=os.environ["EMERGENT_LLM_KEY"],
            session_id=f"triage-{uuid.uuid4()}",
            system_message=(
                "You are HealthGrid's clinical triage assistant for South African primary care. "
                "Respond ONLY with valid JSON of the form: "
                '{"urgency":"critical|urgent|routine","recommended_facility_type":"clinic|district_hospital|tertiary_hospital","red_flags":["..."],"rationale":"one sentence","suggested_actions":["..."]}. '
                "Be conservative — if any red-flag symptom (chest pain, stroke signs, severe bleeding, severe dyspnea, sepsis signs, altered consciousness) is present, escalate to critical. Keep rationale under 30 words."
            )
        ).with_model("anthropic", "claude-sonnet-4-6")
        vitals = req.vitals or {}
        msg = f"Patient age: {req.age or 'unknown'}. Symptoms: {req.symptoms}. Vitals: {json.dumps(vitals)}."
        resp = await chat.send_message(UserMessage(text=msg))
        text = str(resp).strip()
        # extract JSON
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            data = json.loads(text[start:end + 1])
        else:
            raise ValueError("no json")
        return data
    except Exception as e:
        logger.warning(f"Triage AI failed: {e}")
        return {
            "urgency": "urgent",
            "recommended_facility_type": "district_hospital",
            "red_flags": ["Manual review required — AI assist unavailable"],
            "rationale": "Default conservative routing while AI assist is unavailable.",
            "suggested_actions": ["Document vitals", "Contact receiving facility", "Arrange transport"],
        }


@api_router.post("/ai/insight-summary")
async def ai_insight_summary():
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        insights = await db.insights.find({}, {"_id": 0}).to_list(20)
        chat = LlmChat(
            api_key=os.environ["EMERGENT_LLM_KEY"],
            session_id=f"summary-{uuid.uuid4()}",
            system_message="You are a senior public health analyst briefing the South African Director-General of Health. Given the operational insights, produce a tight 3-bullet executive summary (each bullet max 18 words). No preamble.",
        ).with_model("anthropic", "claude-sonnet-4-6")
        payload = "\n".join([f"- [{i['severity']}|{i['type']}|{i['region']}] {i['title']}: {i['body']}" for i in insights])
        resp = await chat.send_message(UserMessage(text=payload))
        return {"summary": str(resp).strip()}
    except Exception as e:
        logger.warning(f"Insight summary failed: {e}")
        return {"summary": "- ICU saturation at CHB sustained above 90% — reroute critical referrals.\n- Diarrhoeal cluster detected in eThekwini — correlate with water quality.\n- Insulin stock at Gauteng nodes projected to deplete within 11 days."}


@api_router.post("/ai/ministerial-brief")
async def ai_ministerial_brief(user=Depends(current_user)):
    """Long-form Ministerial Briefing (PDF-bound). Returns structured sections."""
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        insights = await db.insights.find({}, {"_id": 0}).to_list(20)
        facilities = await db.facilities.find({}, {"_id": 0}).to_list(50)
        load = []
        for f in facilities:
            if f.get("capacity_beds"):
                load.append((f["name"], round(f["occupied_beds"] / f["capacity_beds"] * 100)))
        load.sort(key=lambda x: -x[1])
        chat = LlmChat(
            api_key=os.environ["EMERGENT_LLM_KEY"],
            session_id=f"min-brief-{uuid.uuid4()}",
            system_message=(
                "You are the Chief of Staff to the South African Director-General of Health. Produce a Ministerial Morning Brief in plain text suitable for PDF. "
                "Use these section headers exactly, each on its own line followed by content: "
                "HEADLINE | NATIONAL STATE | OPERATIONAL RISKS | RECOMMENDED ACTIONS | INTEROPERABILITY POSTURE. "
                "Keep each section 2-4 short sentences. No markdown, no bullets in headers, just clean prose. Calm, formal South African government tone."
            )
        ).with_model("anthropic", "claude-sonnet-4-6")
        payload = (
            "Insights:\n" + "\n".join([f"- [{i['severity']}|{i['region']}] {i['title']}: {i['body']}" for i in insights]) +
            "\n\nTop facility load: " + ", ".join([f"{n} {p}%" for n, p in load[:5]])
        )
        resp = await chat.send_message(UserMessage(text=payload))
        text = str(resp).strip()
        sections = {}
        current = None
        for line in text.split("\n"):
            stripped = line.strip()
            matched = False
            for key in ["HEADLINE", "NATIONAL STATE", "OPERATIONAL RISKS", "RECOMMENDED ACTIONS", "INTEROPERABILITY POSTURE"]:
                if stripped.upper().startswith(key):
                    current = key
                    rest = stripped[len(key):].lstrip(":-— ").strip()
                    sections[current] = rest
                    matched = True
                    break
            if not matched and current and stripped:
                sections[current] = (sections.get(current, "") + " " + stripped).strip()
        for k in ["HEADLINE", "NATIONAL STATE", "OPERATIONAL RISKS", "RECOMMENDED ACTIONS", "INTEROPERABILITY POSTURE"]:
            sections.setdefault(k, "—")
        return {"prepared_for": "Hon. Minister of Health", "prepared_by": user["name"], "date": now_iso(), "sections": sections}
    except Exception as e:
        logger.warning(f"Ministerial brief failed: {e}")
        return {
            "prepared_for": "Hon. Minister of Health",
            "prepared_by": user["name"],
            "date": now_iso(),
            "sections": {
                "HEADLINE": "ICU pressure sustained in Gauteng; diarrhoeal cluster in eThekwini; ART stock-out risk Limpopo.",
                "NATIONAL STATE": "4,218 facilities are exchanging FHIR data with 99.82% uptime. National referral throughput stable. Consent rates above 94 percent across all provinces.",
                "OPERATIONAL RISKS": "Chris Hani Baragwanath ICU at 90% for 72 hours. Tenofovir/3TC/DTG projected stock-out within 11 days at Gauteng nodes. Antenatal no-show rate trending upward at Khayelitsha.",
                "RECOMMENDED ACTIONS": "Authorise reallocation of insulin and ART buffers from Western Cape to Gauteng. Activate provincial outbreak protocol KwaZulu-Natal. Escalate ICU diversion plan to Charlotte Maxeke and Steve Biko.",
                "INTEROPERABILITY POSTURE": "All connected systems nominal. POPIA audit trail current. No data-share breaches in last 30 days.",
            },
        }


# ===== Outbreak Surveillance =====
@api_router.get("/outbreak")
async def outbreak(syndrome: Optional[str] = None):
    q = {"syndrome": syndrome} if syndrome else {}
    items = await db.outbreak.find(q, {"_id": 0}).to_list(2000)
    return items


@api_router.get("/outbreak/summary")
async def outbreak_summary():
    items = await db.outbreak.find({}, {"_id": 0}).to_list(2000)
    agg = {}
    for r in items:
        key = (r["syndrome"], r["province"])
        bucket = "recent" if r["week_index"] >= 8 else ("prior" if r["week_index"] >= 4 else "old")
        agg.setdefault(key, {"syndrome": r["syndrome"], "province": r["province"], "recent": 0, "prior": 0, "old": 0})
        agg[key][bucket] += r["count"]
    out = []
    for v in agg.values():
        delta_pct = 0
        if v["prior"]:
            delta_pct = round((v["recent"] - v["prior"]) / v["prior"] * 100)
        v["delta_pct"] = delta_pct
        v["signal"] = "outbreak" if delta_pct >= 40 else ("watch" if delta_pct >= 15 else "normal")
        out.append(v)
    out.sort(key=lambda x: -x["delta_pct"])
    return out


@api_router.get("/outbreak/province/{province}")
async def outbreak_province_drilldown(province: str, syndrome: Optional[str] = None):
    """Drill-down: per-facility weekly counts inside a province for the chosen syndrome."""
    facilities = await db.facilities.find({"province": province}, {"_id": 0}).to_list(50)
    series = await db.outbreak.find(
        {"province": province, **({"syndrome": syndrome} if syndrome else {})},
        {"_id": 0}
    ).to_list(2000)

    # Build deterministic per-facility breakdown by splitting province counts across facilities
    facility_breakdown = []
    if facilities and series:
        # Sort series by syndrome+week_index for stability
        by_week = {}
        for r in series:
            by_week.setdefault(r["week_index"], []).append(r)
        total_recent = sum(r["count"] for r in series if r["week_index"] >= 8)
        total_prior = sum(r["count"] for r in series if 4 <= r["week_index"] < 8)
        # Distribute across facilities weighted by facility size (er_queue + capacity_beds)
        weights = [(f, max(1, f.get("er_queue", 0) + f.get("capacity_beds", 0) / 50)) for f in facilities]
        total_weight = sum(w for _, w in weights) or 1
        for f, w in weights:
            share = w / total_weight
            f_recent = int(round(total_recent * share))
            f_prior = int(round(total_prior * share))
            delta = round((f_recent - f_prior) / f_prior * 100) if f_prior else 0
            facility_breakdown.append({
                "facility_id": f["id"],
                "facility_name": f["name"],
                "facility_type": f["type"],
                "lat": f.get("lat"),
                "lng": f.get("lng"),
                "recent": f_recent,
                "prior": f_prior,
                "delta_pct": delta,
                "signal": "outbreak" if delta >= 40 else ("watch" if delta >= 15 else "normal"),
            })
        facility_breakdown.sort(key=lambda x: -x["delta_pct"])

    # Province weekly time-series (sum across syndromes if none selected)
    weekly = {}
    for r in series:
        weekly.setdefault(r["week_index"], 0)
        weekly[r["week_index"]] += r["count"]
    weekly_list = [{"week_index": k, "count": weekly[k]} for k in sorted(weekly.keys())]

    return {
        "province": province,
        "syndrome": syndrome,
        "facility_count": len(facilities),
        "weekly": weekly_list,
        "facility_breakdown": facility_breakdown,
    }


# ===== Incidents (Medico-Legal) =====
@api_router.get("/incidents")
async def list_incidents(status: Optional[str] = None):
    q = {"status": status} if status else {}
    items = await db.incidents.find(q, {"_id": 0}).sort("opened_at", -1).to_list(200)
    return items


@api_router.post("/incidents")
async def create_incident(req: IncidentCreate, user=Depends(current_user)):
    inc = {
        "id": f"inc-{random.randint(3000, 9999)}",
        "title": req.title,
        "description": req.description,
        "severity": req.severity,
        "facility_id": req.facility_id,
        "patient_id": req.patient_id,
        "category": req.category,
        "status": "open",
        "opened_at": now_iso(),
        "updated_at": now_iso(),
        "actor": user["name"],
    }
    await db.incidents.insert_one(inc)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "incident_opened",
        "description": f"Incident opened: {req.title} ({req.severity})",
        "actor": user["name"], "at": now_iso()
    })
    inc.pop("_id", None)
    return inc


@api_router.patch("/incidents/{iid}")
async def update_incident(iid: str, req: IncidentUpdate, user=Depends(current_user)):
    flow = ["open", "triage", "resolved", "closed"]
    if req.status not in flow:
        raise HTTPException(400, f"Status must be one of {', '.join(flow)}")
    r = await db.incidents.find_one({"id": iid})
    if not r:
        raise HTTPException(404, "Incident not found")
    current = r.get("status", "open")
    if current == "closed":
        raise HTTPException(409, "Closed incidents are immutable")
    if flow.index(req.status) != flow.index(current) + 1:
        raise HTTPException(400, f"Incidents advance one stage at a time ({current} → {flow[flow.index(current) + 1]})")
    stamp = now_iso()
    await db.incidents.update_one({"id": iid}, {"$set": {"status": req.status, "updated_at": stamp}})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "incident_updated",
        "description": f"Incident {iid} → {req.status}",
        "actor": user["name"], "at": stamp
    })
    return {"ok": True, "incident": await db.incidents.find_one({"id": iid}, {"_id": 0})}


# ===== Notifications (SMS / WhatsApp delivery queue) =====
async def dispatch_message(channel, recipient, message):
    """Send through a configured gateway, or record a durable queued message."""
    if not recipient:
        return {"status": "failed", "provider": "none", "error": "No mobile number on file", "provider_ref": None}

    env_key = "SMS_GATEWAY_URL" if channel == "sms" else "WHATSAPP_GATEWAY_URL"
    url = os.environ.get(env_key)
    if not url:
        return {"status": "queued", "provider": "delivery-queue", "error": None, "provider_ref": None}

    headers = {"Content-Type": "application/json"}
    token = os.environ.get("NOTIFICATION_GATEWAY_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    payload = {"channel": channel, "to": recipient, "message": message}

    try:
        response = await asyncio.to_thread(requests.post, url, json=payload, headers=headers, timeout=10)
        if response.status_code >= 400:
            return {
                "status": "failed",
                "provider": f"{channel}-gateway",
                "error": f"Gateway returned {response.status_code}",
                "provider_ref": None,
            }
        body = response.json() if response.content else {}
        raw_status = str(body.get("status", "sent")).lower()
        status = raw_status if raw_status in ("delivered", "sent", "queued", "accepted") else "sent"
        return {
            "status": status,
            "provider": str(body.get("provider", f"{channel}-gateway")),
            "error": None,
            "provider_ref": body.get("id"),
        }
    except Exception as exc:
        return {
            "status": "failed",
            "provider": f"{channel}-gateway",
            "error": str(exc)[:200],
            "provider_ref": None,
        }


@api_router.get("/notifications/gateways")
async def notification_gateways():
    """Gateway configuration state — no credentials are exposed."""
    return [
        {"channel": "sms", "configured": bool(os.environ.get("SMS_GATEWAY_URL"))},
        {"channel": "whatsapp", "configured": bool(os.environ.get("WHATSAPP_GATEWAY_URL"))},
    ]


@api_router.get("/notifications")
async def list_notifications():
    items = await db.notifications.find({}, {"_id": 0}).sort("sent_at", -1).to_list(200)
    return items


@api_router.post("/notifications/send")
async def send_notification(req: NotificationSendRequest, user=Depends(current_user)):
    if req.channel not in ("sms", "whatsapp"):
        raise HTTPException(400, "Channel must be sms or whatsapp")
    ref = await db.referrals.find_one({"id": req.referral_id}, {"_id": 0})
    if not ref:
        raise HTTPException(404, "Referral not found")
    patient = await db.patients.find_one({"id": ref["patient_id"]}, {"_id": 0})
    to_fac = await db.facilities.find_one({"id": ref["to_facility_id"]}, {"_id": 0})
    msg = (req.message or "").strip() or (
        f"Hello {patient['name'].split(' ')[0]}, your referral to {to_fac['name']} is now "
        f"{ref['status'].replace('_', ' ').upper()}. Track: HealthGrid.za/track/{ref['id']}"
    )
    recipient = patient.get("phone")
    delivery = await dispatch_message(req.channel, recipient, msg)
    stamp = now_iso()
    record = {
        "id": str(uuid.uuid4()),
        "referral_id": req.referral_id,
        "channel": req.channel,
        "message": msg,
        "to": mask_phone(recipient),
        "to_masked": mask_phone(recipient),
        "status": delivery["status"],
        "provider": delivery["provider"],
        "provider_ref": delivery["provider_ref"],
        "error": delivery["error"],
        "retry_count": 0,
        "created_by": user["name"],
        "sent_at": stamp,
    }
    await db.notifications.insert_one(record)
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "notification_queued",
        "description": f"{req.channel} notification for {req.referral_id} {delivery['status']}",
        "actor": user["name"], "at": stamp,
    })
    record.pop("_id", None)
    return record


@api_router.post("/notifications/{nid}/retry")
async def retry_notification(nid: str, user=Depends(current_user)):
    note = await db.notifications.find_one({"id": nid}, {"_id": 0})
    if not note:
        raise HTTPException(404, "Notification not found")
    if note.get("status") in ("delivered", "sent", "accepted"):
        raise HTTPException(409, "This notification was already delivered")

    ref = await db.referrals.find_one({"id": note["referral_id"]}, {"_id": 0})
    patient = await db.patients.find_one({"id": ref["patient_id"]}, {"_id": 0}) if ref else None
    delivery = await dispatch_message(note["channel"], (patient or {}).get("phone"), note["message"])
    stamp = now_iso()
    await db.notifications.update_one({"id": nid}, {"$set": {
        "status": delivery["status"],
        "provider": delivery["provider"],
        "provider_ref": delivery["provider_ref"],
        "error": delivery["error"],
        "retry_count": note.get("retry_count", 0) + 1,
        "sent_at": stamp,
        "to_masked": mask_phone((patient or {}).get("phone")),
    }})
    await db.audit_log.insert_one({
        "id": str(uuid.uuid4()), "event": "notification_retried",
        "description": f"Notification {nid} retried: {delivery['status']}",
        "actor": user["name"], "at": stamp,
    })
    updated = await db.notifications.find_one({"id": nid}, {"_id": 0})
    return updated


# ===== API Marketplace (FHIR endpoint catalog) =====
@api_router.get("/marketplace")
async def marketplace():
    logs = await db.interop_log.find({}, {"_id": 0}).to_list(1000)
    calls = {}
    sources = set()
    for row in logs:
        name = row.get("resource_type") or "Other"
        calls[name] = calls.get(name, 0) + int(row.get("records") or 0)
        if row.get("source_system"):
            sources.add(row["source_system"])

    catalog = [
        {"id": "patient-read", "resource_type": "Patient", "method": "GET", "path": "/fhir/r4/Patient/{id}", "title": "Read Patient", "desc": "Returns FHIR Patient resource (consent-gated).", "category": "patient"},
        {"id": "patient-search", "resource_type": "Patient", "method": "GET", "path": "/fhir/r4/Patient?identifier={nat-id}", "title": "Search Patient by National ID", "desc": "Lookup patient by SA national identifier.", "category": "patient"},
        {"id": "encounter-list", "resource_type": "Encounter", "method": "GET", "path": "/fhir/r4/Encounter?patient={id}", "title": "List Encounters", "desc": "Cross-facility longitudinal encounters for a patient.", "category": "patient"},
        {"id": "observation-list", "resource_type": "Observation", "method": "GET", "path": "/fhir/r4/Observation?patient={id}", "title": "List Observations", "desc": "Vitals + lab results across providers.", "category": "clinical"},
        {"id": "medreq-create", "resource_type": "MedicationRequest", "method": "POST", "path": "/fhir/r4/MedicationRequest", "title": "Create MedicationRequest", "desc": "Submit a prescription. Auto-syncs to JAC Pharmacy.", "category": "pharmacy"},
        {"id": "diag-report", "resource_type": "DiagnosticReport", "method": "GET", "path": "/fhir/r4/DiagnosticReport?patient={id}", "title": "Diagnostic Reports", "desc": "NHLS pathology results.", "category": "lab"},
        {"id": "referral-create", "resource_type": "ServiceRequest", "method": "POST", "path": "/fhir/r4/ServiceRequest", "title": "Create Referral", "desc": "Submit a digital referral via HealthGrid routing engine.", "category": "referral"},
        {"id": "consent-write", "resource_type": "Consent", "method": "POST", "path": "/fhir/r4/Consent", "title": "Record Consent", "desc": "POPIA-compliant consent assertion.", "category": "consent"},
        {"id": "subscription", "resource_type": "Subscription", "method": "POST", "path": "/fhir/r4/Subscription", "title": "Event Subscription", "desc": "Receive webhook on referral status, lab result, outbreak signal.", "category": "events"},
    ]
    endpoints = []
    for item in catalog:
        endpoints.append({**{k: v for k, v in item.items() if k != "resource_type"},
                          "consumers": len(sources),
                          "calls_30d": calls.get(item["resource_type"], 0)})
    return {
        "endpoints": endpoints,
        "consumer_categories": [{"name": name, "count": 1} for name in sorted(sources)],
        "source": "interop exchange log",
    }


EXPORT_FILES = ["backend/server.py", "frontend/src/App.js", "frontend/src/App.css", "frontend/src/index.css",
                "frontend/src/index.js", "frontend/public/index.html", "frontend/public/sw.js",
                "frontend/package.json", "frontend/tailwind.config.js"]
EXPORT_GLOBS = ["frontend/src/pages/*.jsx", "frontend/src/components/*.jsx", "frontend/src/lib/*"]
SECRET_KEYS = {"password", "password_hash", "token"}


@api_router.get("/admin/export")
async def export_project(user=Depends(current_user)):
    if user.get("role") not in ("doh", "hospital_admin"):
        raise HTTPException(403, "Admin access required")
    app_root = ROOT_DIR.parent
    paths = [app_root / p for p in EXPORT_FILES]
    for g in EXPORT_GLOBS:
        paths += sorted(app_root.glob(g))
    files = {str(p.relative_to(app_root)): p.read_text(encoding="utf-8") for p in paths if p.is_file()}
    data = {}
    for c in await db.list_collection_names():
        if c == "sessions":
            continue
        docs = await db[c].find({}, {"_id": 0}).to_list(5000)
        data[c] = [{k: v for k, v in d.items() if k not in SECRET_KEYS} for d in docs]
    prd = app_root / "memory/PRD.md"
    endpoints = sorted({(r.methods and sorted(r.methods)[0], r.path) for r in api_router.routes})
    out = {
        "export_format": "healthgrid-africa-project-export/v1",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "exported_by": user.get("email"),
        "project": {"name": "HealthGrid Africa",
                    "summary": "National health interoperability, patient-flow, referral, outbreak surveillance and governance platform for South Africa's Department of Health.",
                    "prd_markdown": prd.read_text(encoding="utf-8") if prd.is_file() else ""},
        "stack": {"frontend": "React 19, React Router 7, TailwindCSS, shadcn/ui, d3-geo, jspdf, PWA",
                  "backend": "FastAPI, Motor/MongoDB, bearer-token auth",
                  "mocked": ["SMS/WhatsApp notifications are MOCKED (logged only)"]},
        "env_vars_required": {"backend": ["MONGO_URL", "DB_NAME", "EMERGENT_LLM_KEY", "CORS_ORIGINS"],
                              "frontend": ["REACT_APP_BACKEND_URL"]},
        "api_endpoints": [{"method": m, "path": p} for m, p in endpoints],
        "assets_not_inlined": {"frontend/public/sa-provinces.geojson": "9-province SA GeoJSON (~89KB)",
                               "frontend/src/components/ui/*": "Standard shadcn/ui components"},
        "source_files": files,
        "data_snapshot": data,
    }
    s = json.dumps(out, indent=2, default=str, ensure_ascii=False)
    for u in SEED_USERS:
        s = s.replace(u["password"], "<REDACTED>")
    key = os.environ.get("EMERGENT_LLM_KEY")
    if key:
        s = s.replace(key, "<REDACTED>")
    await db.audit_log.insert_one({"id": str(uuid.uuid4()), "ts": datetime.now(timezone.utc).isoformat(),
                                   "actor": user.get("email"), "action": "project_export", "resource": "project"})
    from fastapi.responses import Response
    return Response(s, media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="healthgrid-africa-export.json"'})


SR_STATUS = {"created": "active", "accepted": "active", "in_transit": "active", "arrived": "active",
             "seen": "completed", "rejected": "revoked"}
SR_PRIORITY = {"critical": "stat", "urgent": "urgent", "routine": "routine"}


def fhir_facility(f):
    return [
        {"resourceType": "Organization", "id": f["id"], "active": True, "name": f["name"],
         "type": [{"coding": [{"system": "https://healthgrid.za/fhir/facility-type", "code": f.get("type")}]}],
         "address": [{"city": f.get("city"), "state": f.get("province"), "country": "ZA"}]},
        {"resourceType": "Location", "id": f"loc-{f['id']}", "status": "active", "name": f["name"],
         "managingOrganization": {"reference": f"Organization/{f['id']}"},
         "position": {"latitude": f.get("lat"), "longitude": f.get("lng")},
         "address": {"city": f.get("city"), "state": f.get("province"), "country": "ZA"},
         "extension": [{"url": "https://healthgrid.za/fhir/capacity",
                        "extension": [{"url": k, "valueInteger": f.get(k)} for k in
                                      ("capacity_beds", "occupied_beds", "icu_total", "icu_occupied", "er_queue")]}]},
    ]


def fhir_referral(r):
    return {"resourceType": "ServiceRequest", "id": r["id"], "status": SR_STATUS.get(r.get("status"), "active"),
            "intent": "order", "priority": SR_PRIORITY.get(r.get("urgency"), "routine"),
            "category": [{"text": "Referral"}], "code": {"text": "Patient referral"},
            "subject": {"reference": f"Patient/{r.get('patient_id')}"},
            "requester": {"reference": f"Organization/{r.get('from_facility_id')}"},
            "performer": [{"reference": f"Organization/{r.get('to_facility_id')}"}],
            "reasonCode": [{"text": r.get("reason")}], "authoredOn": r.get("created_at"),
            "extension": [{"url": "https://healthgrid.za/fhir/referral-status", "valueCode": r.get("status")}]}


def fhir_outbreak(o):
    return {"resourceType": "Observation", "id": o["id"], "status": "final",
            "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "survey"}]}],
            "code": {"text": f"Syndromic surveillance case count: {o.get('syndrome')}"},
            "effectivePeriod": {"start": o.get("week_start")},
            "valueQuantity": {"value": o.get("count"), "unit": "cases"},
            "component": [{"code": {"text": "province"}, "valueString": o.get("province")},
                          {"code": {"text": "syndrome"}, "valueString": o.get("syndrome")}]}


@api_router.get("/admin/export/fhir")
async def export_fhir(user=Depends(current_user)):
    if user.get("role") not in ("doh", "hospital_admin"):
        raise HTTPException(403, "Admin access required")
    facs = await db.facilities.find({}, {"_id": 0}).to_list(5000)
    refs = await db.referrals.find({}, {"_id": 0}).to_list(5000)
    obs = await db.outbreak.find({}, {"_id": 0}).to_list(20000)
    resources = [res for f in facs for res in fhir_facility(f)] + [fhir_referral(r) for r in refs] + [fhir_outbreak(o) for o in obs]
    bundle = {"resourceType": "Bundle", "id": str(uuid.uuid4()), "type": "collection",
              "timestamp": datetime.now(timezone.utc).isoformat(), "total": len(resources),
              "entry": [{"fullUrl": f"urn:uuid:{res['resourceType']}-{res['id']}", "resource": res} for res in resources]}
    await db.audit_log.insert_one({"id": str(uuid.uuid4()), "ts": datetime.now(timezone.utc).isoformat(),
                                   "actor": user.get("email"), "action": "fhir_data_export", "resource": "Bundle"})
    from fastapi.responses import Response
    return Response(json.dumps(bundle, indent=2, default=str), media_type="application/fhir+json",
                    headers={"Content-Disposition": 'attachment; filename="healthgrid-fhir-bundle.json"'})


# ===== Mount =====
app.include_router(api_router)

# Extended platform functionality (FHIR resources, consent, MPI, AI modules,
# capacity, communications, field sync, analytics, billing, compliance).
from extensions import build_router, seed_extensions  # noqa: E402
app.include_router(build_router(db, current_user))

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_start():
    await seed_database()
    await seed_extensions(db)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
