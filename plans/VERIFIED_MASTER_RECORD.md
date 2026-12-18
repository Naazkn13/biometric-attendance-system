# AttendPay — Verified System Master Record & Audit

> **Generated & Verified:** October 19, 2026  
> **Source Repository:** `Naazkn13/biometric-attendance-system`  
> **Current Working Branch:** `nuzhat/excel-fix` (synced with `origin/feature/whispr-ai`, 26 commits ahead of `main`)  
> **Live Deployments:**
> - Web Frontend: https://attendance-sigma-one.vercel.app (Next.js 16 on Vercel)
> - Backend API: https://attendance-production-38c4.up.railway.app (FastAPI on Railway)
> - Database: Supabase PostgreSQL (direct `service_role` queries via supabase-py)
> - Mobile App: React Native / Expo SDK 54 ("AttendPay", Android preview APK configured in EAS)

---

## 1. Project Progress & Executive Status

### Is the project fully done?
**No. It is approximately 85% complete and running in active production/staging, but has critical hardware, security, and mobile bugs that prevent it from being considered "fully done".**

| Subsystem | Completion | Status | Critical Blockers / Notes |
| :--- | :---: | :---: | :--- |
| **Backend Core** | 90% | Live on Railway | Session pairing, auto-checkout, payroll calculation, overrides working. **Bug in `main.py` (`get_system_config`), admin endpoints lack JWT auth, JWT secret key is hardcoded fallback.** |
| **Database (Supabase)** | 95% | Live | 14 core tables + 3 Whispr AI tables. All 17 tables match application queries. Service role key currently committed in Git. |
| **Web Frontend (Next.js)** | 95% | Live on Vercel | 18 pages (Admin + Employee portal). Full parity with backend endpoints. |
| **Mobile App (Expo)** | 80% | Build ready | 19 screens/layouts. Tab navigation, push notifications, role dashboards. **2 broken API endpoints** (`/api/overrides/log` vs `/api/corrections/log`, and bulk array finalize vs single UUID). |
| **Yari Road Biometric Device** | 100% | Operational | Newer ZKTeco device, polls every 60s via `cloud_local_agent.py` over TCP port 4370. |
| **Andheri Biometric Device** | 25% | **BLOCKED** | Old 2017 firmware (Ver 6.60). Silent on pyzk queries. ADMS push fails. Requires manual USB `.dat` export or hardware upgrade. |
| **Automated Testing** | 70% | Available | Playwright E2E (`tests/test_leaves_e2e.spec.js`) and API test (`test_whispr_api.py`) passing. Contains hardcoded user credentials. |

---

## 2. Plan Verification: What Was Saved vs What Is True

Over time, 12 different plan and report files accumulated in `plans/` and root docs. Here is the verified truth for every document:

| File | Claimed Topic | Verification Status | Truth in Actual Codebase |
| :--- | :--- | :--- | :--- |
| **`CLAUDE.md`** | "No auth middleware — system is internal/LAN only" | ❌ **OUTDATED** | JWT authentication was introduced in `backend/app/routers/auth.py` and `auth_utils.py` with roles `ADMIN`, `SUPERADMIN`, `HM`, `EMPLOYEE`. |
| **`CLAUDE.md`** | "Tables: `overrides`, `holidays`" | ❌ **OUTDATED** | Actual table names are `session_overrides` and `calendar_days`. |
| **`CLAUDE.md`** | Current branch `Nuzhat/Andheri-Integration` | ❌ **OUTDATED** | Active branch is `nuzhat/excel-fix` (also tracking `feature/whispr-ai`). |
| **`plans/FINAL_PLAN.md`** | Core session pairing, auto-checkout, recalculation | ✅ **VERIFIED** | Matches `session_builder.py` (30s interval), `auto_checkout.py` (15m interval), `override_applicator.py`. |
| **`plans/andheri-device-report.md`** | Andheri device cannot connect via pyzk | ✅ **VERIFIED** | Real hardware limitation of firmware Ver 6.60 (Jan 2017). Relay `andheri_relay.py` built as hybrid poller + proxy, but device refuses to push ADMS. |
| **`plans/system_master_plan.md`** | Multi-location & shift rules | ✅ **VERIFIED** | Shabnam & Asifa special rules active in `special_attendance.py`. Shruti conveyance (₹30/day) active in `payroll_worker.py`. |
| **`plans/mobile_app_plan.md` & `react_native_build_plan.md`** | Porting web to React Native / Expo | ⚠️ **PARTIAL** | Core tabs ported, EAS configured. Voice AI is partially implemented with `expo-speech` but voice recognition hook is a simulated prototype. |
| **`plans/audit.md`** | Ingestion idempotency & out-of-order handling | ✅ **VERIFIED** | `raw_punches` deduplication (`duplicate_of`, 120s threshold) and `attendance_sessions` status transitions implemented. |
| **`plans/multi-location-design.md`** | Locations and Devices tables | ✅ **VERIFIED** | `locations` and `devices` tables present and queried in session builder for cross-location detection. |
| **`plans/start_backend.md` & `vercel_frontend_deployment.md`** | Local startup & Vercel deployment | ✅ **VERIFIED** | Standard commands and CORS origins in `main.py` include `https://attendance-sigma-one.vercel.app` and `https://.*\.vercel\.app`. |

---

## 3. Concrete Business Logic & Formulas (Payroll & Attendance)

### Attendance Session Pairing (`session_builder.py`)
- Runs every **30 seconds** via APScheduler.
- Orders raw unprocessed punches chronologically (`punch_time ASC`).
- **Punch In**: If no open session exists for `(employee_id, session_date)`, creates an `OPEN` session.
- **Punch Out**: If an open session exists, checks gap:
  - If `< 2 minutes`: ignored as duplicate button mash.
  - If `≥ 2 minutes`: closes session (`COMPLETE`), sets `gross_hours` and `net_hours`.
- **Auto-Checkout Reopening**: If an `AUTO_CHECKOUT` session exists, an incoming punch-out replaces the auto-checkout time and sets status to `REOPENED`.
- **Cross-Location Detection**: If `punch_in_location_id != punch_out_location_id`, marks `is_cross_location = True`.

### Auto Checkout (`auto_checkout.py`)
- Runs every **15 minutes**.
- Checks open sessions where current time exceeds `shift.end_time + 30 minutes` buffer.
- Caps session at shift end time, marks status `AUTO_CHECKOUT`.

### Special Attendance Worker (`special_attendance.py`)
- Runs every night at **00:30 AM**.
- Targets yesterday. Checks if it was **Monday (0)** or **Thursday (3)**.
- If it was a holiday in `calendar_days`, skips.
- If it is Thursday and the preceding Monday was a holiday, skips.
- For **Shabnam Shaikh**: normalizes session to 9:00 AM – 5:30 PM (8.5 hrs).
- For **Asifa Shaikh**: normalizes session to 9:30 AM – 5:30 PM (8.0 hrs).
- Triggers automatic payroll recalculation for their month.

### Payroll Calculation (`payroll_worker.py`)
1. **Month Base**: 30 days fixed (`DAYS_IN_MONTH = 30`).
2. **Per Day Salary**: `basic_salary / 30` (rounded half-up to 2 decimals).
3. **Per Hour Rate**: `per_day_salary / shift_hours`.
4. **Sundays & Holidays**:
   - Both are **PAID DAYS OFF**.
   - If not worked: employee receives normal `per_day_salary`.
   - If worked: employee receives normal `per_day_salary` + **1.0x Overtime Pay** for all hours worked.
   - If admin explicitly creates an active `MARK_ABSENT` override for a Sunday/Holiday: pay is **₹0** (no paid off).
5. **Deficit / Short Hours**:
   - On working days (Mon-Sat), if `worked_hours < shift_hours`, deficit is deducted at `deficit_hours * per_hour_rate`.
6. **Loss of Pay (LOP)**: `days_absent * per_day_salary`.
7. **Salary Cut**: `lop_deduction + short_hours_deduction`.
8. **Day Salary Earned**: `max(0, basic_salary - salary_cut)`.
9. **PL (Paid Leave) Adjustment**:
   - 1 paid leave entitlement per month.
   - Unused paid leave encashment bonus: `(1 - paid_leaves_used) * per_day_salary`.
   - *Retroactive rule for April 2026*: Only `shabnam`, `shruti`, `yogesh`, `shamim` receive this bonus.
10. **Conveyance Allowance**:
    - **₹30 per day present**, hardcoded exclusively for **Shruti Kate**.
11. **Professional Tax (PT)**: ₹200 fixed deduction.
12. **Final Salary Formula**:
    Final Salary = Day Salary + Overtime Pay + PL Adjustment + Conveyance - PT

---

## 4. Full List of Bugs, Security Flaws & Potential Issues

### Critical Production Bugs
1. **NameError in `backend/app/main.py:182`**:
   - `GET /api/system-config` executes `db = get_supabase()`, but `get_supabase` is NOT imported at module level or inside `get_system_config`. Calling this endpoint immediately crashes with a 500 internal server error.
2. **Mobile API Endpoint Mismatch (`mobile/services/api.ts:143`)**:
   - Mobile calls `api.get('/api/overrides/log')`. The backend endpoint in `overrides.py` is mounted as `@router.get("/corrections/log")` with prefix `/api`. The mobile Corrections Log tab crashes with a 404 Not Found error.
3. **Mobile Payroll Finalize Mismatch (`mobile/services/api.ts:217`)**:
   - Mobile sends `{ payroll_ids: string[] }`. Backend `PayrollFinalizeRequest` expects `{ payroll_id: UUID }`. Finalizing payroll from the mobile app fails with 422 Unprocessable Entity.

### High Security & Integrity Risks
1. **Admin Endpoints Lack JWT Authentication**:
   - Routers `employees.py` (19 endpoints), `attendance.py` (5 endpoints), `overrides.py` (5 endpoints), `payroll.py` (9 endpoints), `payslip.py` (2 endpoints), and `holidays.py` (6 endpoints) have zero authentication dependencies. Any anonymous HTTP request to Railway can delete employees, alter salaries, or inject overrides.
2. **JWT Secret Key Fallback in Production**:
   - In `backend/app/config.py:15`, `jwt_secret_key: str = "your-secret-key-change-in-production"`.
   - The production `.env` file does NOT define `JWT_SECRET_KEY`. As a result, tokens are signed with the public default secret.
3. **Committed Secrets in Git History**:
   - `backend/.env` containing live Supabase service_role keys and database credentials was committed to git.
   - `mobile/google-services.json` is committed to git.
   - `tests/test_leaves_e2e.spec.js` contains hardcoded plaintext passwords (`nuzhat`, `nuzz@1306`, `TestEmp@123`).
4. **FastAPI Route Shadowing**:
   - In `backend/app/main.py`, `app.include_router(employees.router, prefix="/api")` is included before `app.include_router(devices.router, prefix="/api")`. Both routers define `GET /devices` and `PUT /devices/{device_id}`. The handlers in `devices.py` are shadowed.
5. **Supabase 1000-Row Pagination Limit**:
   - Supabase PostgREST default limit is 1,000 rows. In `session_builder.py` and `attendance.py`, `raw_punches` and `attendance_sessions` queries do not page results. As punches grow, records beyond 1,000 will be silently ignored.

---

## 5. Hardware & Device Connectivity Matrix

```
[Main Clinic: Yari Road]
  └─ ZKTeco / eSSL Device (SN: 4266542501559, IP: 192.168.1.201:4370)
        │ (TCP pyzk poll every 60s)
        ▼
     Windows PC (cloud_local_agent.py)
        │ (POST /api/sync/upload-dat)
        ▼
     Railway Backend (FastAPI) ───► Supabase DB

[Branch Clinic: Andheri]
  └─ ZKTeco Device (SN: 170371318, IP: 192.168.0.155:4370, Firmware: Ver 6.60 Jan 2017)
        │
        ├─► Path 1: pyzk TCP/UDP ────► ❌ FAILS (Machine firmware drops data/returns 0 logs)
        ├─► Path 2: ADMS Push to :8080 ─► ❌ FAILS (Device heartbeat works, but does not push punches)
        └─► Path 3: USB Drive Export ──► ✅ 100% RELIABLE (Export 1_attlog.dat -> Upload via Sync page)
```

---

## 6. Action Items for Next Development Sessions

1. **Fix `backend/app/main.py`**: Add `from app.database import get_supabase` to `get_system_config` or at top of file.
2. **Fix `mobile/services/api.ts`**:
   - Change `/api/overrides/log` to `/api/corrections/log`.
   - Update `finalizePayroll` to loop or update backend to accept `payroll_ids` array.
3. **Lock Down Backend Admin Endpoints**: Add `current_user: dict = Depends(require_role(["ADMIN", "SUPERADMIN"]))` to all routes in `employees.py`, `payroll.py`, `overrides.py`, `attendance.py`, and `holidays.py`.
4. **Rotate & Secure Keys**:
   - Add strong `JWT_SECRET_KEY` to Railway environment variables.
   - Add `.env` and `google-services.json` to `.gitignore` and rotate Supabase keys if this repository is ever shared.
5. **Permanent Solution for Andheri**:
   - Short term: Keep using USB export via web/mobile sync page.
   - Long term: Upgrade biometric device to a newer model supporting ZKTeco Standalone SDK or modern ADMS firmware.
