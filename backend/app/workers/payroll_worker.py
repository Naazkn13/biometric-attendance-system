"""Payroll Worker — Payroll Calculation.

Per-employee, per-month calculation using effective session data
(after overrides applied). Uses Python Decimal for exact arithmetic.
Daily overtime granularity.

Business Rules (confirmed by user):
- Month = 30 days (all days including Sundays)
- Per Day Salary = Basic Salary / 30
- Per Hour Rate = Per Day Salary / Shift Hours
- Overtime rate = 1x (same per-hour rate, no multiplier)
- Sundays are PAID OFFS:
    - If employee works on Sunday → all hours = overtime (extra pay)
    - If employee does NOT work on Sunday → they still get per-day salary
- Working days = Mon-Sat (6 days/week)
- Short hours deduction: proportional (worked_hours / shift_hours × per_day_salary)
- Professional Tax (PT) = ₹200 hardcoded deduction
"""

import logging
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional

from app.database import get_supabase

logger = logging.getLogger(__name__)

# Hardcoded values per user confirmation
DAYS_IN_MONTH = Decimal("30")
PT_DEDUCTION = Decimal("200")


async def calculate_payroll(employee_id: str, period_start: date, period_end: date) -> dict:
    """Calculate payroll for an employee for a given period. Returns payroll record data."""
    db = get_supabase()

    # Get employee info
    emp_result = db.table("employees").select("*, shifts(*)").eq("id", employee_id).execute()
    if not emp_result.data:
        raise ValueError(f"Employee not found: {employee_id}")

    employee = emp_result.data[0]
    shift = employee.get("shifts", {}) or {}

    basic_salary = Decimal(str(employee.get("basic_salary", 0)))
    shift_hours = Decimal(str(shift.get("shift_hours", 8)))

    # Derived rates (unrounded Decimal for exact Excel-matching precision;
    # rounded to 2 decimals only when serialized for display)
    per_day_salary = basic_salary / DAYS_IN_MONTH
    per_hour_rate = per_day_salary / shift_hours

    # Get all sessions in period (already have overrides applied)
    sessions_result = db.table("attendance_sessions") \
        .select("*") \
        .eq("employee_id", employee_id) \
        .gte("session_date", period_start.isoformat()) \
        .lte("session_date", period_end.isoformat()) \
        .in_("status", ["COMPLETE", "AUTO_CHECKOUT", "REOPENED"]) \
        .order("session_date") \
        .execute()

    sessions = sessions_result.data or []

    # Fetch holidays in the payroll period from calendar_days
    holidays_result = db.table("calendar_days") \
        .select("date, description") \
        .eq("day_type", "HOLIDAY") \
        .gte("date", period_start.isoformat()) \
        .lte("date", period_end.isoformat()) \
        .execute()
    holiday_dates = {h["date"]: h.get("description", "Holiday") for h in (holidays_result.data or [])}

    # Fetch approved leaves
    leaves_result = db.table("leave_requests") \
        .select("*") \
        .eq("employee_id", employee_id) \
        .eq("status", "APPROVED") \
        .gte("leave_date", period_start.isoformat()) \
        .lte("leave_date", period_end.isoformat()) \
        .execute()
    
    approved_leaves = {leave["leave_date"]: leave for leave in (leaves_result.data or [])}

    # Fetch active MARK_ABSENT overrides for the period.
    # When an admin explicitly marks a Sunday or holiday as absent, we honour
    # that instruction and give zero pay for the day (no automatic paid-off credit).
    absent_overrides_result = db.table("session_overrides") \
        .select("session_date") \
        .eq("employee_id", employee_id) \
        .eq("override_type", "MARK_ABSENT") \
        .eq("is_active", True) \
        .gte("session_date", period_start.isoformat()) \
        .lte("session_date", period_end.isoformat()) \
        .execute()
    admin_absent_dates = {r["session_date"] for r in (absent_overrides_result.data or [])}

    # Group sessions by date for daily calculation
    daily_data = {}
    for session in sessions:
        sd = session["session_date"]
        if sd not in daily_data:
            daily_data[sd] = []
        daily_data[sd].append(session)

    # Deduplicate: when a date has multiple sessions (from duplicate syncs),
    # apply these rules to keep only one session per date:
    #   1. Prefer overridden sessions over non-overridden ones
    #   2. If multiple overridden sessions exist, keep only the most recently updated
    #   3. If no overridden sessions, keep only the most recently updated
    for sd, day_sessions in daily_data.items():
        if len(day_sessions) > 1:
            overridden = [s for s in day_sessions if s.get("has_override")]
            if overridden:
                candidates = overridden
            else:
                candidates = day_sessions

            # Keep only the most recently updated session
            best = max(candidates, key=lambda s: s.get("updated_at", ""))
            daily_data[sd] = [best]
            logger.info(f"Dedup {sd}: kept session {best['id'][:12]} ({best.get('net_hours', 0)}h), "
                       f"discarded {len(day_sessions) - 1} duplicate(s)")

    # Calculate per-day
    total_worked_hours = Decimal("0")
    total_overtime = Decimal("0")
    total_deficit = Decimal("0")
    total_day_salary = Decimal("0")
    total_overtime_pay = Decimal("0")
    days_present = 0
    days_absent = 0
    working_days_count = 0
    daily_breakdown = []
    holidays_count = 0
    holidays_worked = 0
    paid_leaves_count = 0
    unpaid_leaves_count = 0
    warnings = []
    pl_entitlement = 1

    # Process each day in the period
    current = period_start
    while current <= period_end:
        current_str = current.isoformat()
        day_sessions = daily_data.get(current_str, [])
        is_sunday = current.weekday() == 6  # Sunday = 6
        is_holiday = current_str in holiday_dates  # From calendar_days table
        is_paid_off = is_sunday or is_holiday  # Both are paid days off
        is_working = not is_paid_off  # Working day = not Sunday and not holiday

        if is_working:
            working_days_count += 1
        if is_holiday:
            holidays_count += 1

        day_details = {
            "date": current_str,
            "is_working_day": is_working,
            "is_sunday": is_sunday,
            "is_holiday": is_holiday,
            "holiday_name": holiday_dates.get(current_str),
            "sessions": [],
            "was_overridden": False,
            "auto_checkout_uncorrected": False,
        }

        if is_paid_off and current_str in admin_absent_dates:
            # ─── ADMIN-FORCED ABSENT on a Sunday / Holiday ───
            # Admin explicitly marked this employee absent via correction.
            # Override the paid-day-off rule: give zero salary and count as absent.
            days_absent += 1
            day_details["is_admin_absent"] = True
            day_details["was_overridden"] = True
            day_details["total_hours"] = 0
            day_details["day_salary"] = 0
            day_details["total_day_pay"] = 0
            logger.info(f"Admin-forced absent on paid-off day {current_str}: zero salary applied")

        elif is_paid_off:
            # ─── PAID DAY OFF (Sunday or Holiday) ───
            # Employee always gets per_day_salary for Sundays.
            # If they also worked, those hours are OVERTIME (extra).
            day_salary = per_day_salary  # paid off regardless

            if day_sessions:
                # Sunday with attendance → hours = overtime
                day_hours = Decimal("0")
                for s in day_sessions:
                    net = _session_exact_hours(s)
                    day_hours += net
                    session_detail = {
                        "session_id": s["id"],
                        "punch_in": s.get("punch_in_time"),
                        "punch_out": s.get("punch_out_time"),
                        "net_hours": float(net.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                        "status": s["status"],
                        "has_override": s.get("has_override", False),
                        "has_biometric_punch": bool(s.get("punch_in_id") or s.get("punch_out_id")),
                    }
                    day_details["sessions"].append(session_detail)
                    if s.get("has_override"):
                        day_details["was_overridden"] = True
                    if s["status"] == "AUTO_CHECKOUT" and not s.get("has_override", False):
                        day_details["auto_checkout_uncorrected"] = True
                        warnings.append(f"Uncorrected AUTO_CHECKOUT on {current_str}")

                # All Sunday hours are overtime (extra pay on top of paid off)
                sunday_ot_pay = day_hours * per_hour_rate
                total_overtime += day_hours
                total_overtime_pay += sunday_ot_pay
                total_worked_hours += day_hours

                day_details["total_hours"] = float(day_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["overtime_hours"] = float(day_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["sunday_overtime"] = is_sunday
                day_details["holiday_overtime"] = is_holiday
                if is_holiday:
                    holidays_worked += 1
                day_details["day_salary"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["overtime_pay"] = float(sunday_ot_pay.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["total_day_pay"] = float((day_salary + sunday_ot_pay).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

                days_present += 1
                logger.info(f"Sunday work on {current_str}: {day_hours:.2f}h overtime → ₹{sunday_ot_pay:.2f}")
            else:
                # No punch on Sunday → just paid off, normal day pay
                day_details["total_hours"] = 0
                day_details["day_salary"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["total_day_pay"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

            total_day_salary += day_salary

        elif is_working:
            # ─── WORKING DAY (Mon-Sat) ───
            if day_sessions:
                day_hours = Decimal("0")
                for s in day_sessions:
                    net = _session_exact_hours(s)
                    day_hours += net
                    session_detail = {
                        "session_id": s["id"],
                        "punch_in": s.get("punch_in_time"),
                        "punch_out": s.get("punch_out_time"),
                        "net_hours": float(net.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                        "status": s["status"],
                        "has_override": s.get("has_override", False),
                        "has_biometric_punch": bool(s.get("punch_in_id") or s.get("punch_out_id")),
                    }
                    day_details["sessions"].append(session_detail)
                    if s.get("has_override"):
                        day_details["was_overridden"] = True
                    if s["status"] == "AUTO_CHECKOUT" and not s.get("has_override", False):
                        day_details["auto_checkout_uncorrected"] = True
                        warnings.append(f"Uncorrected AUTO_CHECKOUT on {current_str}")

                # Special Attendance for Asifa: normalize Mon/Thu (when present) to shift_hours (8h),
                # unless that day or (for Thu) the preceding Monday was a holiday.
                if "asifa" in employee.get("name", "").lower() and current.weekday() in (0, 3):
                    preceding_mon_holiday = (
                        current.weekday() == 3
                        and (current - timedelta(days=3)).isoformat() in holiday_dates
                    )
                    if not preceding_mon_holiday:
                        day_hours = shift_hours
                        day_details["special_attendance"] = True

                total_worked_hours += day_hours
                days_present += 1

                # Day salary = proportional to hours worked (capped at shift_hours)
                effective_hours = min(day_hours, shift_hours)
                day_salary = per_day_salary * effective_hours / shift_hours

                day_details["total_hours"] = float(day_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                day_details["day_salary"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

                # Overtime (hours above shift_hours)
                if day_hours > shift_hours:
                    daily_ot = day_hours - shift_hours
                    ot_pay = daily_ot * per_hour_rate
                    total_overtime += daily_ot
                    total_overtime_pay += ot_pay
                    day_details["overtime_hours"] = float(daily_ot.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                    day_details["overtime_pay"] = float(ot_pay.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                    day_details["total_day_pay"] = float((day_salary + ot_pay).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                elif day_hours < shift_hours:
                    # Short hours (deficit)
                    daily_deficit = shift_hours - day_hours
                    total_deficit += daily_deficit
                    day_details["deficit_hours"] = float(daily_deficit.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                    day_details["total_day_pay"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                else:
                    day_details["total_day_pay"] = float(day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

                total_day_salary += day_salary
            else:
                # Absent on working day
                leave_info = approved_leaves.get(current_str)
                
                if leave_info:
                    day_details["is_leave"] = True
                    day_details["leave_type"] = leave_info.get("leave_type")
                    if leave_info.get("is_paid"):
                        # Paid leave
                        paid_leaves_count += 1
                        day_details["is_paid_leave"] = True
                        # Credit hours and salary so it's not considered absent/deficit
                        day_details["total_hours"] = float(shift_hours)
                        day_details["day_salary"] = float(per_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                        day_details["deficit_hours"] = 0
                        day_details["total_day_pay"] = float(per_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                        total_day_salary += per_day_salary
                        total_worked_hours += shift_hours
                    else:
                        # Unpaid leave
                        unpaid_leaves_count += 1
                        days_absent += 1
                        day_details["is_unpaid_leave"] = True
                        day_details["total_hours"] = 0
                        day_details["day_salary"] = 0
                        day_details["deficit_hours"] = 0
                        day_details["total_day_pay"] = 0
                else:
                    # Normal absence without explicit portal request
                    # Every employee gets 1 day Paid Leave (PL) per month:
                    # The first absence is auto-covered as their Paid Leave!
                    if paid_leaves_count < pl_entitlement:
                        paid_leaves_count += 1
                        day_details["is_paid_leave"] = True
                        day_details["leave_type"] = "PAID_LEAVE"
                        day_details["total_hours"] = float(shift_hours)
                        day_details["day_salary"] = float(per_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                        day_details["deficit_hours"] = 0
                        day_details["total_day_pay"] = float(per_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
                        total_day_salary += per_day_salary
                        total_worked_hours += shift_hours
                        logger.info(f"Auto-applied 1 day Paid Leave (PL) for {employee_id} on {current_str}")
                    else:
                        days_absent += 1
                        day_details["total_hours"] = 0
                        day_details["day_salary"] = 0
                        day_details["deficit_hours"] = 0
                        day_details["total_day_pay"] = 0

        daily_breakdown.append(day_details)
        current += timedelta(days=1)

    # Sandwich Rule: if a paid-off day (Sunday/Holiday) with no attendance is
    # sandwiched between two working days that both have no attendance
    # (including PL + Absent, or Absent + Absent), cut the paid-off day.
    for idx, d in enumerate(daily_breakdown):
        if not (d.get("is_sunday") or d.get("is_holiday")):
            continue
        if d.get("sessions") or d.get("is_admin_absent"):
            continue

        prev_w = next(
            (daily_breakdown[j] for j in range(idx - 1, -1, -1) if daily_breakdown[j].get("is_working_day")),
            None,
        )
        next_w = next(
            (daily_breakdown[j] for j in range(idx + 1, len(daily_breakdown)) if daily_breakdown[j].get("is_working_day")),
            None,
        )
        if prev_w and next_w and not prev_w.get("sessions") and not next_w.get("sessions"):
            days_absent += 1
            d["is_sandwich_cut"] = True
            d["day_salary"] = 0
            d["total_day_pay"] = 0
            warnings.append(f"Sandwich rule cut applied on {d['date']}")

    # Final salary computation (Top-Down based on fixed basic_salary)
    expected_hours = Decimal(str(working_days_count)) * shift_hours
    missing_hours = max(Decimal("0"), expected_hours - total_worked_hours)
    
    lop_deduction = Decimal(str(days_absent)) * per_day_salary
    short_hours_deduction = total_deficit * per_hour_rate
    salary_cut = lop_deduction + short_hours_deduction

    # Base is always 30 days (basic_salary). In 31-day months, 1 Sunday is not
    # paid as a separate paid-off and is instead replaced by the 31st day.
    total_day_salary = max(Decimal("0"), basic_salary - salary_cut)

    # PL (Paid Leave) Adjustment — Unused Leave Encashment
    # If the employee took their 1 day PL during the month, unused_pl = 0 (0 extra pay at bottom).
    # If the employee took NO leave during the month, unused_pl = 1 (+1 day salary bonus at bottom).
    unused_pl = max(0, pl_entitlement - paid_leaves_count)

    pl_adjustment = Decimal(str(unused_pl)) * per_day_salary

    # Conveyance — ₹40 per day physically present at clinic/office, only for Shruti Kate
    emp_name_lower = employee.get("name", "").lower()
    if "shruti" in emp_name_lower:
        # Physical office days present only (requires a biometric punch; excludes PL,
        # holidays, and synthetic leave/holiday adjustment overrides with no punch)
        office_days_present = sum(
            1 for d in daily_breakdown
            if d.get("is_working_day") and any(s.get("has_biometric_punch") for s in d.get("sessions", []))
        )
        conveyance = (Decimal("40") * Decimal(str(office_days_present))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    else:
        conveyance = Decimal("0")

    # Final = total day salaries + overtime pay + PL adjustment + conveyance - PT
    final_salary = (total_day_salary + total_overtime_pay + pl_adjustment + conveyance - PT_DEDUCTION).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    if pl_adjustment > 0:
        logger.info(f"PL adjustment for {employee_id}: {unused_pl} unused day(s) → +₹{pl_adjustment}")

    calculation_details = {
        "daily_breakdown": daily_breakdown,
        "warnings": warnings,
        "per_day_salary": float(per_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "per_hour_rate": float(per_hour_rate.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "shift_hours_per_day": float(shift_hours),
        "days_in_month": int(DAYS_IN_MONTH),
        "pt_deduction": float(PT_DEDUCTION),
        "total_day_salary": float(total_day_salary.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "total_overtime_pay": float(total_overtime_pay.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "pl_entitlement": pl_entitlement,
        "unused_pl_days": unused_pl,
        "pl_adjustment": float(pl_adjustment.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "conveyance": float(conveyance),
        "holidays_in_period": holidays_count,
        "holidays_worked": holidays_worked,
        "paid_leaves_count": paid_leaves_count,
        "unpaid_leaves_count": unpaid_leaves_count,
        "holiday_list": [{
            "date": d,
            "description": desc
        } for d, desc in holiday_dates.items()],
    }

    payroll_data = {
        "employee_id": employee_id,
        "period_start": period_start.isoformat(),
        "period_end": period_end.isoformat(),
        "total_working_days": working_days_count,
        "days_present": days_present,
        "days_absent": days_absent,
        "total_worked_hours": float(total_worked_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "expected_hours": float(expected_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "missing_hours": float(missing_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "overtime_hours": float(total_overtime.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "basic_salary": float(basic_salary),
        "salary_cut": float(salary_cut.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "overtime_pay": float(total_overtime_pay.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        "final_salary": float(final_salary),
        "calculation_details": calculation_details,
        "status": "DRAFT",
    }

    # Upsert payroll record
    existing = db.table("payroll_records") \
        .select("id, version") \
        .eq("employee_id", employee_id) \
        .eq("period_start", period_start.isoformat()) \
        .eq("period_end", period_end.isoformat()) \
        .in_("status", ["DRAFT"]) \
        .execute()

    if existing.data:
        # Update existing DRAFT
        old = existing.data[0]
        payroll_data["version"] = old["version"] + 1
        payroll_data["calculated_at"] = datetime.utcnow().isoformat()
        db.table("payroll_records").update(payroll_data).eq("id", old["id"]).execute()
        payroll_data["id"] = old["id"]
    else:
        payroll_data["calculated_at"] = datetime.utcnow().isoformat()
        result = db.table("payroll_records").insert(payroll_data).execute()
        if result.data:
            payroll_data["id"] = result.data[0]["id"]

    logger.info(f"Payroll calculated: employee={employee_id}, period={period_start}–{period_end}, final=₹{final_salary}")
    return payroll_data


def _count_working_days(start: date, end: date) -> int:
    """Count working days (Mon-Sat). Only Sundays are off."""
    count = 0
    current = start
    while current <= end:
        if current.weekday() < 6:  # Mon=0 ... Sat=5; Sun=6 is off
            count += 1
        current += timedelta(days=1)
    return count


def _is_working_day(d: date) -> bool:
    """Check if a date is a working day (Mon-Sat). Only Sunday is a day-off."""
    return d.weekday() < 6  # Sun=6 is the only non-working day


def _session_exact_hours(session: dict) -> Decimal:
    """Return unrounded session duration in hours from punch_in/out when consistent with net_hours.

    Falls back to stored net_hours when punch timestamps are missing or when an
    admin override (e.g. OVERRIDE_HOURS / MARK_PRESENT) set net_hours directly.
    """
    stored = Decimal(str(session.get("net_hours", 0) or 0))
    pin_str = session.get("punch_in_time")
    pout_str = session.get("punch_out_time")
    if pin_str and pout_str:
        try:
            pin = datetime.fromisoformat(pin_str.replace("Z", "+00:00"))
            pout = datetime.fromisoformat(pout_str.replace("Z", "+00:00"))
            exact = max(Decimal("0"), Decimal(str((pout - pin).total_seconds())) / Decimal("3600"))
            if abs(exact - stored) <= Decimal("0.015"):
                return exact
        except (ValueError, TypeError):
            pass
    return stored
