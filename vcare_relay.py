"""
V-Care Hospital — Local Agent (PyZK Pull → Cloud Sync)
=======================================================
Uses the same proven method as the Yarroad local agent.

Connects to the ZKTeco biometric device on the hospital LAN,
pulls attendance records every 60 seconds, and pushes them to
the Railway backend via the /api/sync/upload-dat endpoint.

Device Details:
    Device Name : x 2008
    Serial No.  : NFZ8250200789
    Platform    : ZLM60_TFT
    Firmware    : Ver 8.0.4.3-20230515
    Employees   : 9 registered
    Fingerprints: 18 enrolled

Requirements:
    pip install pyzk requests

Usage:
    python vcare_relay.py                    (uses configured IP)
    python vcare_relay.py 192.168.x.x       (override device IP)

Must be on the same WiFi/LAN as the V-Care ZKTeco device.
"""

import time
import sys
import json
import hashlib
import subprocess
import requests
import logging
import os
from datetime import datetime
from zk import ZK

# ════════════════════════════════════════
# CONFIGURATION — V-CARE HOSPITAL
# ════════════════════════════════════════
DEVICE_IP = "192.168.0.201"            # V-Care device IP (confirmed on hospital WiFi)
DEVICE_PORT = 4370                      # ZKTeco default ZK protocol port
DEVICE_SN = "NFZ8250200789"            # V-Care device serial number
DEFAULT_CLOUD_BASE_URL = "https://vcare-attendance-backend.onrender.com"
REMOTE_CONFIG_URL = "https://raw.githubusercontent.com/Naazkn13/biometric-attendance-system/Nuzhat/V-care/vcare_config.json"
POLL_INTERVAL_SECONDS = 60              # Poll every 60 seconds
# ════════════════════════════════════════

_cached_cloud_base_url = DEFAULT_CLOUD_BASE_URL


def get_cloud_base_url():
    """Resolve active backend base URL from remote config (falls back to cached/default)."""
    global _cached_cloud_base_url
    try:
        resp = requests.get(f"{REMOTE_CONFIG_URL}?t={int(time.time())}", timeout=5)
        if resp.status_code == 200:
            url = (resp.json() or {}).get("api_url", "").strip().rstrip("/")
            if url.startswith("http"):
                _cached_cloud_base_url = url
    except Exception:
        pass
    return _cached_cloud_base_url


def get_cloud_api_url():
    """Return full upload-dat endpoint URL."""
    return f"{get_cloud_base_url()}/api/sync/upload-dat"


def sync_device_users(users):
    """Sync enrolled users from device to cloud only when the device user list changes."""
    if not users:
        return
    normalized = sorted(
        [
            {
                "device_user_id": str(u.user_id).strip(),
                "name": (u.name or "").strip() or f"User {u.user_id}",
            }
            for u in users
            if str(u.user_id).strip()
        ],
        key=lambda x: x["device_user_id"],
    )
    payload_str = json.dumps(normalized, sort_keys=True)
    digest = hashlib.sha256(payload_str.encode("utf-8")).hexdigest()
    hash_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vcare_users.sha256")

    if os.path.exists(hash_file):
        try:
            if open(hash_file, "r", encoding="utf-8").read().strip() == digest:
                return
        except Exception:
            pass

    try:
        resp = requests.post(
            f"{get_cloud_base_url()}/api/sync/sync-users",
            json={"device_sn": DEVICE_SN, "users": normalized},
            timeout=30,
        )
        if resp.status_code == 200:
            res = resp.json()
            logger.info(
                f"User Sync OK: created={res.get('created', 0)}, "
                f"updated={res.get('updated', 0)}, deactivated={res.get('deactivated', 0)}"
            )
            with open(hash_file, "w", encoding="utf-8") as f:
                f.write(digest)
        else:
            logger.error(f"User Sync API Error: {resp.status_code} - {resp.text}")
    except Exception as e:
        logger.error(f"User Sync Error: {e}")

# Log to file next to this script
LOG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vcare_agent.log")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    handlers=[
        logging.FileHandler(LOG_FILE, encoding="utf-8"),
        logging.StreamHandler(),
    ]
)
logger = logging.getLogger(__name__)


def sync_data(device_ip):
    """Connect to device, pull attendance, push to cloud."""
    zk = ZK(device_ip, port=DEVICE_PORT, timeout=10, ommit_ping=True)
    conn = None
    try:
        conn = zk.connect()

        # Disable device briefly to ensure clean data transfer
        try:
            conn.disable_device()
        except Exception:
            pass  # Some models don't support this

        attendances = conn.get_attendance()
        device_users = conn.get_users()

        # Re-enable device immediately
        try:
            conn.enable_device()
        except Exception:
            pass

        sync_device_users(device_users)

        if not attendances:
            logger.info("No records found on device.")
            return

        # Build ATTLOG lines (from August 1, 2026 onwards)
        lines = []
        cutoff = datetime(2026, 8, 1)
        for att in attendances:
            if att.timestamp < cutoff:
                continue
                
            dt_str = att.timestamp.strftime('%Y-%m-%d %H:%M:%S')
            lines.append(f"{att.user_id}\t{dt_str}\t{att.status}\t{att.punch}")

        if lines:
            attlog_data = "\n".join(lines)
            logger.info(f"Found {len(lines)} records. Pushing to cloud...")

            files = {'file': ('sync.dat', attlog_data, 'text/plain')}
            data = {'device_sn': DEVICE_SN}

            resp = requests.post(get_cloud_api_url(), files=files, data=data, timeout=60)

            if resp.status_code == 200:
                result = resp.json()
                logger.info(
                    f"Cloud Sync OK: {result['inserted']} new, "
                    f"{result['errors']} errors."
                )
            else:
                logger.error(f"Cloud API Error: {resp.status_code} - {resp.text}")

    except Exception as e:
        logger.error(f"Connection Error: {e}")
    finally:
        if conn:
            try:
                conn.disconnect()
            except Exception:
                pass


def stop_previous_instances():
    """Stop any older running vcare_relay.py process so only this version runs."""
    current_pid = os.getpid()
    pid_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vcare_relay.pid")

    # 1. Stop any process recorded in vcare_relay.pid
    if os.path.exists(pid_file):
        try:
            old_pid = int(open(pid_file, "r", encoding="utf-8").read().strip())
            if old_pid and old_pid != current_pid:
                if os.name == "nt":
                    subprocess.run(["taskkill", "/F", "/PID", str(old_pid)], capture_output=True)
                else:
                    os.kill(old_pid, 15)
        except Exception:
            pass

    # 2. On Windows, also stop any earlier vcare_relay.py started without a PID file
    if os.name == "nt":
        try:
            ps_cmd = (
                f"Get-CimInstance Win32_Process | "
                f"Where-Object {{ $_.ProcessId -ne {current_pid} -and $_.CommandLine -like '*vcare_relay.py*' }} | "
                f"ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}"
            )
            subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, timeout=10)
        except Exception:
            pass

    try:
        with open(pid_file, "w", encoding="utf-8") as f:
            f.write(str(current_pid))
    except Exception:
        pass


if __name__ == "__main__":
    stop_previous_instances()

    # Allow overriding device IP from command line
    device_ip = sys.argv[1] if len(sys.argv) > 1 else DEVICE_IP

    logger.info("=" * 55)
    logger.info("V-Care Hospital Agent STARTING")
    logger.info(f"  Device IP   : {device_ip}:{DEVICE_PORT}")
    logger.info(f"  Device SN   : {DEVICE_SN}")
    logger.info(f"  Cloud API   : {get_cloud_api_url()}")
    logger.info(f"  Poll every  : {POLL_INTERVAL_SECONDS}s")
    logger.info("=" * 55)

    while True:
        sync_data(device_ip)
        time.sleep(POLL_INTERVAL_SECONDS)
