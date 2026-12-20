"""Endpoint for manual sync from USB or Local Agent.

Handles file uploads (like 1_attlog.dat) from the Next.js frontend,
parsing them using the same logic as the ADMS push endpoint.
"""

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from pydantic import BaseModel
from typing import List
from datetime import datetime, date
import traceback
import logging

from app.database import get_supabase
from app.utils.timezone import parse_device_datetime

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/sync", tags=["Sync"])

@router.post("/upload-dat")
async def upload_dat_file(
    file: UploadFile = File(...),
    device_sn: str = Form("MANUAL_USB")
):
    """Process a .dat or .txt file containing ZKTeco ATTLOG data."""
    if not file.filename.endswith(('.dat', '.txt', '.log')):
        raise HTTPException(status_code=400, detail="Must be a .dat or .txt file")

    contents = await file.read()
    body_text = contents.decode("utf-8", errors="replace").strip()

    if not body_text:
        return {"inserted": 0, "errors": 0, "message": "Empty file"}

    db = get_supabase()

    inserted_count = 0
    error_count = 0
    error_details = []
    punches_to_insert = []

    for line in body_text.split("\n"):
        line = line.strip()
        if not line:
            continue

        try:
            parts = line.split("\t")
            if len(parts) < 2:
                # Sometimes comma separated or space separated depending on export
                parts = line.split()
                if len(parts) < 2:
                    error_count += 1
                    continue
                # If space separated, part[0] is user, part[1] is date, part[2] is time
                if len(parts) >= 3 and "-" in parts[1] and ":" in parts[2]:
                    device_user_id = parts[0].strip()
                    punch_time_str = f"{parts[1].strip()} {parts[2].strip()}"
                    status_code = parts[3].strip() if len(parts) > 3 else "0"
                    verify_mode = parts[4].strip() if len(parts) > 4 else "0"
                else:
                    device_user_id = parts[0].strip()
                    punch_time_str = parts[1].strip()
                    status_code = parts[2].strip() if len(parts) > 2 else "0"
                    verify_mode = parts[3].strip() if len(parts) > 3 else "0"
            else:
                device_user_id = parts[0].strip()
                punch_time_str = parts[1].strip()
                status_code = parts[2].strip() if len(parts) > 2 else "0"
                verify_mode = parts[3].strip() if len(parts) > 3 else "0"

            punch_time_utc = parse_device_datetime(punch_time_str)

            raw_payload = {
                "device_user_id": device_user_id,
                "punch_time_local": punch_time_str,
                "status_code": status_code,
                "verify_mode": verify_mode,
                "device_sn": device_sn,
                "raw_line": line,
                "source": "USB_UPLOAD"
            }
            
            punches_to_insert.append({
                "device_user_id": device_user_id,
                "punch_time": punch_time_utc.isoformat(),
                "device_sn": device_sn,
                "raw_payload": raw_payload,
                "is_processed": False,
            })

            # Batch insert every 1000 records
            if len(punches_to_insert) >= 1000:
                try:
                    db.table("raw_punches").upsert(
                        punches_to_insert,
                        on_conflict="device_sn,device_user_id,punch_time",
                        ignore_duplicates=True,
                    ).execute()
                    inserted_count += len(punches_to_insert)
                    punches_to_insert = []
                except Exception as e:
                    logger.error(f"Error during batch insert: {e}")
                    error_count += len(punches_to_insert)
                    punches_to_insert = []

        except Exception as e:
            err_msg = f"Line '{line[:80]}': {type(e).__name__}: {e}"
            logger.error(f"Error processing: {err_msg}")
            logger.error(traceback.format_exc())
            error_details.append(err_msg)
            error_count += 1
            continue
            
    # Insert remaining records
    if punches_to_insert:
        try:
            db.table("raw_punches").upsert(
                punches_to_insert,
                on_conflict="device_sn,device_user_id,punch_time",
                ignore_duplicates=True,
            ).execute()
            inserted_count += len(punches_to_insert)
        except Exception as e:
            logger.error(f"Error during final batch insert: {e}")
            error_count += len(punches_to_insert)

    # Update device last_seen_at if syncing from cloud agent
    if device_sn and device_sn != "MANUAL_USB":
        try:
            db.table("devices").update({
                "last_seen_at": datetime.utcnow().isoformat(),
                "poll_status": "ok"
            }).eq("device_sn", device_sn).execute()
        except Exception as e:
            logger.error(f"Failed to update device status for {device_sn}: {e}")

    logger.info(f"USB Sync for {device_sn}: {inserted_count} inserted, {error_count} errors")
    return {
        "inserted": inserted_count,
        "errors": error_count,
        "error_details": error_details[:10],
        "message": f"Successfully processed {inserted_count} punches."
    }


class DeviceUserItem(BaseModel):
    device_user_id: str
    name: str = ""


class SyncUsersRequest(BaseModel):
    device_sn: str = "NFZ8250200789"
    users: List[DeviceUserItem]


@router.post("/sync-users")
async def sync_device_users(req: SyncUsersRequest):
    """Sync enrolled users from the biometric device to the employees table."""
    if not req.users:
        return {"created": 0, "updated": 0, "deactivated": 0, "message": "Empty user list ignored"}

    db = get_supabase()
    existing_res = db.table("employees").select("id, name, device_user_id, is_active").execute()
    existing_by_uid = {
        str(emp["device_user_id"]).strip(): emp
        for emp in (existing_res.data or [])
        if emp.get("device_user_id") is not None
    }

    device_uids = set()
    created = 0
    updated = 0
    deactivated = 0

    for u in req.users:
        uid = str(u.device_user_id).strip()
        if not uid:
            continue
        device_uids.add(uid)
        clean_name = (u.name or "").strip() or f"User {uid}"

        existing = existing_by_uid.get(uid)
        if existing:
            patch = {}
            if clean_name and existing.get("name") != clean_name:
                patch["name"] = clean_name
            if existing.get("is_active") is False:
                patch["is_active"] = True
            if patch:
                db.table("employees").update(patch).eq("id", existing["id"]).execute()
                updated += 1
        else:
            db.table("employees").insert({
                "name": clean_name,
                "device_user_id": uid,
                "basic_salary": 0,
                "joining_date": date.today().isoformat(),
                "is_active": True,
            }).execute()
            created += 1

    # Soft-delete active employees that were removed from the device
    for uid, existing in existing_by_uid.items():
        if uid not in device_uids and existing.get("is_active") is not False:
            db.table("employees").update({"is_active": False}).eq("id", existing["id"]).execute()
            deactivated += 1

    logger.info(f"User Sync ({req.device_sn}): created={created}, updated={updated}, deactivated={deactivated}")
    return {"created": created, "updated": updated, "deactivated": deactivated}
