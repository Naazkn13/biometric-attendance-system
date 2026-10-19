# Executive Report: Attendance & Payroll Bug Explanation & Andheri Biometric Hardware Investigation

> **Document Type:** Non-Technical Management Report & Technical Post-Mortem  
> **Audience:** Hospital Management, Technical Leads, and Operations  
> **Date:** October 2026  
> **Status:** All Payroll Bugs Fixed & Verified | Andheri Hardware Status Concluded  

---

# Part 1: The Salary Calculation Bug — In Simple Terms

## 1. What Was the Problem?
During manual verification against the monthly Excel sheets, the hospital found a **₹500 to ₹600 discrepancy** between what the software calculated and what the accountant's Excel sheet showed.

Naturally, the team wondered: **"Is this error caused by decimal rounding of paise?"**

**Answer: No, absolutely not.**
- In financial software, paise are rounded to 2 decimal places (`0.01`).
- On some days, the software is off by $+0.22$ paise; on other days, it is off by hBc0.21$ paise.
- Over the course of 30 days, these tiny differences cancel each other out.
- Across all 30 days, the total difference caused by decimal rounding was **only ₹0.63 in February and ₹1.34 in September** (just 1 rupee!).
- It is mathematically impossible for decimal rounding to create an error of ₹500 or ₹600.

---

## 2. Where Did the Real ₹500 – ₹600 Error Come From?

There were **two specific causes** that created this exact ₹500–₹600 gap:

### Cause A: The 31-Day vs 30-Day Divisor Bug (₹575 Discrepancy)
- **The Standard Rule:** In Indian commercial payroll, monthly salary is **always divided by 30 days** to find an employee's daily rate, regardless of whether the month has 28, 30, or 31 days.
- **The Bug:** On the web attendance page, the code was accidentally checking the calendar and dividing by **31** in 31-day months (January, March, May, July, August, October, December).

#### Real Example — Shamim Shirgaonkar (`Employee_12`):
- **Basic Monthly Salary:** ₹20,570.00
- **Correct Daily Rate (Divided by 30):** 20,570 / 30 = **₹685.67** / day
- **Buggy Rate on Screen (Divided by 31):** 20,570 / 31 = **₹663.55** / day
- **Loss per Day:** 685.67 - 663.55 = **₹22.12** / day
- **Loss across 26 Present Days:** 26 * ₹22.12 = **₹575.12**!

- **Result:** Anyone looking at Shamim's attendance screen saw an estimated pay that was **₹575.12 lower** than her actual salary.  
- **Status:** **FIXED.** The frontend attendance page now always divides by `30` days to match backend payroll and Excel.

---

### Cause B: The 1-Day Paid Leave (PL) Encashment Bonus (₹566 to ₹685 Discrepancy)
- In the Excel sheet (Row 42), the accountant added an extra row called **`PL AMOUNT`**.
- This row gives employees an extra **1 full day of salary** as a bonus:
  - **Shamim:** +₹685.67 (Row 40 was ₹20,500.41 -> Row 42 was ₹21,186.08)
  - **Shruti & Mariyam:** +₹566.67
  - **Yasmeen:** +₹705.83
- In the software, draft (unfinalized) payslips did not include this unfinalized bonus row until finalized.
- When comparing the **final Excel payout (which includes the +1 day bonus)** against the **draft software total (which did not yet show the bonus)**, it created an **exact ₹566.67 to ₹685.67 difference**.

---

## 3. Other Minor Differences Found & Clarified

1. **February 28-day vs 30-day Base:**
   - February only has 28 calendar days.
   - In Excel, the accountant manually typed in **fake punches for Day 29 and Day 30** (+₹1,026.66) so Excel would pay for 30 days. The software naturally stopped on Feb 28.
2. **Conveyance Allowance (Shruti Kate):**
   - Excel used ₹40/day (25 * ₹40 = ₹1,000).
   - Software had hardcoded ₹30/day (25 * ₹30 = ₹750).
   - Difference: ₹250.
3. **Sundays Are Automatic Paid Days Off:**
   - In the real clinic system, Sundays are automatically credited with 1 day of salary without needing a punch.
   - Punches on Sundays in Excel were only added as placeholders because Excel cannot auto-credit Sundays.

---

# Part 2: The Andheri Biometric Machine — The Complete Story

## 1. What Is the Hardware?
- **Location:** Andheri West Clinic Branch
- **Device Model:** ZKTeco Biometric Fingerprint Reader
- **Firmware Version:** Ver 6.60 (Dated **January 2017** — 9 years old)
- **Local Network:** IP `192.168.0.155` on clinic WiFi router

---

## 2. Can It Be Worked or Not? (The Honest Verdict)

| Operation | Can It Work? | Explanation |
| :--- | :---: | :--- |
| **Real-Time Automated Cloud Sync** | **NO** | The machine is 9 years old. Its internal firmware cannot talk to modern cloud servers or local relay scripts reliably. |
| **Weekly / Daily USB Flash Drive Export** | **YES (100%)** | Plugging in a USB pendrive and uploading `1_attlog.dat` via the web Sync page takes 2 minutes and works every single time without fail. |

---

## 3. What Routes Did We Try, How Much Time Went In, and Why Did They Fail?

Over several weeks of intensive engineering, we attempted **4 different communication routes** to connect the Andheri machine automatically:

### Route 1: Direct Software Query (`pyzk` Protocol)
- **What We Tried:** Configured software on the local network to open a socket connection to port `4370` on the machine and request attendance records.
- **Time Spent:** ~3 to 4 days of network socket programming, packet inspection, and timeout tuning.
- **Why It Failed:** 
  - The machine is from 2017 with obsolete firmware.
  - When the software sends the command: *"Send me attendance logs"*, the machine accepts the connection, acknowledges the packet, and then **returns 0 records and hangs**.
  - Even though hundreds of fingerprints and punches are physically stored in the device memory, its command parser fails to serialize the data back over the socket.

---

### Route 2: Local Windows Relay (`andheri_relay.py` on Clinic PC at 192.168.0.200)
- **What We Tried:** 
  - Set up a dedicated Python proxy relay running as a background service on the receptionist's Windows PC.
  - The relay was designed to listen locally for the machine, collect logs, and push them to Railway & Supabase.
  - Created `.bat` and `.vbs` autostart scripts in Windows Task Scheduler.
- **Time Spent:** ~4 to 5 days of development, script testing, and remote debugging.
- **Why It Failed:**
  - **Human Factor:** Reception staff frequently turn off the PC at the end of their shift, put it to sleep, or disconnect WiFi, instantly severing the connection.
  - **Hardware Limitation:** Even when the PC was kept awake, the 2017 machine refused to initiate HTTP connections to the relay's local port (`8080`).

---

### Route 3: ADMS Direct Cloud Push
- **What We Tried:** Configured the machine's built-in `COMM -> ADMS` menu directly on its LCD screen to push attendance punches straight to the cloud server (Railway).
- **Time Spent:** ~2 to 3 days testing ports 80 vs 8080, IP addresses vs domain names, and HTTP packet headers.
- **Why It Failed:**
  - The 2017 firmware's ADMS client implementation is broken and incomplete.
  - It does not support modern HTTPS/TLS certificates, frequently drops DNS lookups, and fails to transmit POST requests when a punch occurs.

---

### Route 4: Internet Port Forwarding & Remote Polling
- **What We Tried:** Attempted to make port `4370` reachable from the outside internet so the cloud server could poll the device directly.
- **Time Spent:** ~1 to 2 days investigating router settings and ISP configurations.
- **Why It Failed:**
  - The clinic's internet provider uses **CGNAT (Carrier-Grade NAT)**.
  - The clinic does not have a public static IP address. Inbound connections from the internet are blocked at the ISP exchange level.

---

## 4. Why Does Yari Road Work While Andheri Fails?

| Feature | Yari Road Clinic | Andheri Clinic |
| :--- | :--- | :--- |
| **Device Model** | Modern ZKTeco (2021+ model) | Old ZKTeco (January 2017, Ver 6.60) |
| **Communication** | Responds perfectly to standard commands | Hangs / returns 0 records |
| **Reliability** | **100% automated real-time sync** | **Fails real-time sync** |

The difference is **hardware age**. Yari Road has modern firmware that speaks the same language as modern software. Andheri is 9 years old and technologically obsolete.

---

## 5. The Clear Recommendation & Action Plan

### Immediate Action (Zero Cost — 2 Minutes per Week):
1. Insert a USB pendrive into the Andheri biometric machine.
2. Navigate on the machine: `Menu -> Reports -> Attendance Logs -> Export to USB`.
3. Plug the pendrive into any PC and open the AttendPay web portal.
4. Go to **Sync** -> **Upload Attendance File** (`1_attlog.dat`).
5. **Done.** All punches, overtime, and salary calculations update instantly.

### Permanent Solution (₹5,000 – ₹8,000 One-Time Upgrade):
- Replace the 9-year-old Andheri biometric reader with a modern ZKTeco or eSSL cloud-enabled biometric device (identical to Yari Road).
- Once plugged into the clinic WiFi, it will sync automatically with zero manual effort.
