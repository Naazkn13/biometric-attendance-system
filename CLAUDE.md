# Attendance & Payroll System

Biometric attendance tracking and payroll system for a small eye hospital. Integrates ZKTeco/eSSL devices with a cloud backend.

## Architecture

```
frontend/          Next.js 16 (App Router) — deployed on Vercel (https://attendance-sigma-one.vercel.app)
backend/           FastAPI + Supabase + APScheduler — deployed on Railway (https://attendance-production-38c4.up.railway.app)
mobile/            Expo SDK 54 / React Native 0.81.5 ("AttendPay") — EAS Android preview APK
cloud_local_agent.py   Local Python script; polls Yari Road ZKTeco device via pyzk and pushes to cloud
andheri_relay.py   Local hybrid poller + HTTP proxy for Andheri ZKTeco device
```

**Database:** Supabase (Postgres). Backend uses the `service_role` key. No ORM — raw Supabase client queries.

**Device integration:**
1. **Yari Road:** Newer ZKTeco device polled over LAN (TCP 4370) by `cloud_local_agent.py` which pushes to `/api/sync/upload-dat`. Working 100%.
2. **Andheri:** Legacy ZKTeco device (Ver 6.60, 2017). ZK protocol and ADMS push fail due to old firmware. Uses manual USB `.dat` export via web/mobile sync page.

## Backend

```
backend/app/
  main.py           FastAPI app, CORS config, lifespan (starts APScheduler: session_builder, auto_checkout, device_poller, special_attendance)
  config.py         Settings from .env (pydantic-settings)
  database.py       Supabase singleton
  routers/          adms, attendance, auth, devices, employee_portal, employees, holidays, leaves, notifications, overrides, payroll, payslip, sync, users, voice
  workers/          session_builder (30s), auto_checkout (15m), device_poller (60s), special_attendance (00:30 nightly), payroll_worker, recalculation, override_applicator
  schemas/          Pydantic request/response models
  utils/            auth_utils.py (JWT creation/verification, password hash), timezone.py
```

**Run backend:**
```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

## Frontend & Mobile

- **Frontend:** Next.js 16 App Router under `frontend/src/app/`. Pages include: `attendance`, `corrections`, `devices`, `employees`, `holidays`, `leaves`, `login`, `payroll`, `payslips`, `recalculation`, `shifts`, `sync`, `users`, and `employee/*` portal pages.
- **Mobile:** Expo SDK 54 under `mobile/`. Role-based tab navigation (Admin vs Employee), push notifications (`expo-notifications`), and EAS build configuration.

## Database Schema (17 Tables)

- Core (14): `shifts`, `employees`, `users`, `leave_requests`, `leave_balances`, `locations`, `devices`, `raw_punches`, `attendance_sessions`, `session_overrides`, `manual_corrections_log`, `payroll_records`, `calendar_days`, `system_config`
- Whispr AI (3): `voice_interaction_log`, `notifications`, `device_tokens`

## Branches

- `main` — production base
- `nuzhat/excel-fix` — current active branch (contains feature/whispr-ai, 26 commits ahead of main)

## Detailed Reference

See `plans/VERIFIED_MASTER_RECORD.md` for exhaustive business formulas, API matrix, hardware connectivity diagnostics, and known bugs.

