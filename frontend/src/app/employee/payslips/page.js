'use client';

import { useState, useEffect } from 'react';
import { getMyPayslips } from '@/lib/api';

function numberToWords(num) {
    if (num === 0) return 'Zero Rupees Only';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
        'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const n = Math.round(Math.abs(num));
    if (n < 20) return ones[n] + ' Rupees Only';
    if (n < 100) return (tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '')) + ' Rupees Only';
    if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' And ' + numberToWords(n % 100).replace(' Rupees Only', '') : '') + ' Rupees Only';
    if (n < 100000) {
        const t = Math.floor(n / 1000);
        const r = n % 1000;
        return (t < 20 ? ones[t] : tens[Math.floor(t / 10)] + (t % 10 ? ' ' + ones[t % 10] : '')) + ' Thousand' + (r ? ' ' + numberToWords(r).replace(' Rupees Only', '') : '') + ' Rupees Only';
    }
    if (n < 10000000) {
        const l = Math.floor(n / 100000);
        const r = n % 100000;
        return (l < 20 ? ones[l] : tens[Math.floor(l / 10)] + (l % 10 ? ' ' + ones[l % 10] : '')) + ' Lakh' + (r ? ' ' + numberToWords(r).replace(' Rupees Only', '') : '') + ' Rupees Only';
    }
    return String(n) + ' Rupees Only';
}

function getCompanyName(employeeName) {
    if (employeeName && employeeName.toLowerCase().includes('shamim')) return 'Aashu Healthcare LLP';
    return 'ASHU EYE HOSPITAL';
}

export default function EmployeePayslipsPage() {
    const [payslips, setPayslips] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedPayslipId, setSelectedPayslipId] = useState(null);
    const [paperMode, setPaperMode] = useState('letterhead');
    const [headerSpaceMm, setHeaderSpaceMm] = useState(60);

    const now = new Date();
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);

    // Load saved print preferences
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const savedMode = localStorage.getItem('payslip_paper_mode');
            if (savedMode) setPaperMode(savedMode);
            const savedSpace = localStorage.getItem('payslip_header_space');
            if (savedSpace && !isNaN(Number(savedSpace))) setHeaderSpaceMm(Number(savedSpace));
        }
    }, []);

    const handlePaperModeChange = (mode) => {
        setPaperMode(mode);
        if (typeof window !== 'undefined') localStorage.setItem('payslip_paper_mode', mode);
    };

    const handleHeaderSpaceChange = (val) => {
        const clamped = Math.max(30, Math.min(100, Number(val)));
        setHeaderSpaceMm(clamped);
        if (typeof window !== 'undefined') localStorage.setItem('payslip_header_space', String(clamped));
    };

    const loadPayslips = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await getMyPayslips(year, month);
            setPayslips(data || []);
        } catch (err) {
            setError(err.message || 'Failed to load payslips');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadPayslips(); }, [year, month]);

    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const fmt = (val) => val === undefined || val === null ? '₹0' : `₹${Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const handlePrint = (id) => {
        setSelectedPayslipId(id);
        setTimeout(() => window.print(), 400);
    };

    const selectedPayslip = payslips.find(p => p.id === selectedPayslipId);

    const cardStyle = {
        background: '#ffffff', borderRadius: '16px', padding: '24px',
        border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
    };

    const inputStyle = {
        padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: '8px',
        fontSize: '14px', fontFamily: 'inherit', color: '#0f172a', background: '#fff',
        width: '100%'
    };

    return (
        <div>
            <div style={{ ...cardStyle, marginBottom: '24px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#1e293b', marginBottom: '24px' }}>My Payslips</h2>
                
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '16px', marginBottom: '24px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 200px' }}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Month</label>
                        <select value={month} onChange={(e) => setMonth(Number(e.target.value))} style={inputStyle}>
                            <option value="">All Months</option>
                            {monthNames.map((name, i) => <option key={i} value={i + 1}>{name}</option>)}
                        </select>
                    </div>
                    <div style={{ flex: '1 1 200px' }}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Year</label>
                        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} min={2020} max={2030} style={inputStyle} />
                    </div>
                    <div>
                        <button onClick={loadPayslips} disabled={loading} style={{
                            padding: '10px 24px', background: '#3b82f6', color: 'white', borderRadius: '8px',
                            fontWeight: 600, fontSize: '14px', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                            opacity: loading ? 0.7 : 1, height: '42px'
                        }}>
                            {loading ? 'Loading...' : 'Filter'}
                        </button>
                    </div>
                </div>

                {error && <div style={{
                    background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)',
                    color: '#ef4444', padding: '12px 16px', borderRadius: '10px', fontSize: '14px', marginBottom: '16px'
                }}>❌ {error}</div>}

                {!loading && payslips.length === 0 && (
                    <div style={{ padding: '60px 0', textAlign: 'center', color: '#64748b' }}>
                        No finalized payslips found for the selected period.
                    </div>
                )}

                {!loading && payslips.length > 0 && (
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ borderBottom: '2px solid #f1f5f9' }}>
                                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94a3b8' }}>Period</th>
                                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94a3b8' }}>Net Pay</th>
                                    <th style={{ padding: '12px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94a3b8' }}>Status</th>
                                    <th style={{ padding: '12px', textAlign: 'right', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#94a3b8' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {payslips.map((p) => {
                                    const d = new Date(p.period_start);
                                    const periodName = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
                                    return (
                                        <tr key={p.id} style={{ borderBottom: '1px solid #f8fafc' }}>
                                            <td style={{ padding: '16px 12px', fontSize: '14px', fontWeight: 600, color: '#1e293b' }}>
                                                {periodName}
                                            </td>
                                            <td style={{ padding: '16px 12px', fontSize: '15px', fontWeight: 700, color: '#334155' }}>
                                                {fmt(p.final_salary)}
                                            </td>
                                            <td style={{ padding: '16px 12px' }}>
                                                <span style={{ padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 700, background: 'rgba(16,185,129,0.1)', color: '#10b981' }}>
                                                    FINAL
                                                </span>
                                            </td>
                                            <td style={{ padding: '16px 12px', textAlign: 'right' }}>
                                                <button onClick={() => setSelectedPayslipId(selectedPayslipId === p.id ? null : p.id)} style={{
                                                    background: selectedPayslipId === p.id ? '#fef2f2' : '#eff6ff',
                                                    border: `1px solid ${selectedPayslipId === p.id ? '#fecaca' : '#bfdbfe'}`,
                                                    color: selectedPayslipId === p.id ? '#dc2626' : '#2563eb',
                                                    fontWeight: 600, fontSize: '13px', cursor: 'pointer', padding: '6px 12px', borderRadius: '6px', marginRight: '12px'
                                                }}>
                                                    {selectedPayslipId === p.id ? 'Hide' : 'View'}
                                                </button>
                                                <button onClick={() => handlePrint(p.id)} style={{
                                                    background: '#f1f5f9', border: '1px solid #e2e8f0', color: '#475569', fontWeight: 600, fontSize: '13px', cursor: 'pointer', padding: '6px 12px', borderRadius: '6px'
                                                }}>
                                                    Print
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {selectedPayslip && (
                <div style={{ marginTop: '24px' }}>
                    {/* Interactive Print Toolbar - Hidden in Print */}
                    <div className="no-print" style={{
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '12px 18px',
                        marginBottom: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '12px',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#475569' }}>Paper Type:</span>
                                <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '8px', padding: '3px', border: '1px solid #e2e8f0' }}>
                                    <button
                                        type="button"
                                        onClick={() => handlePaperModeChange('letterhead')}
                                        style={{
                                            padding: '6px 12px',
                                            borderRadius: '6px',
                                            border: 'none',
                                            fontSize: '0.8rem',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            background: paperMode === 'letterhead' ? '#0d7377' : 'transparent',
                                            color: paperMode === 'letterhead' ? '#fff' : '#475569',
                                            transition: 'all 0.15s'
                                        }}
                                    >
                                        📄 Pre-printed Letterhead
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handlePaperModeChange('plain')}
                                        style={{
                                            padding: '6px 12px',
                                            borderRadius: '6px',
                                            border: 'none',
                                            fontSize: '0.8rem',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            background: paperMode === 'plain' ? '#0d7377' : 'transparent',
                                            color: paperMode === 'plain' ? '#fff' : '#475569',
                                            transition: 'all 0.15s'
                                        }}
                                    >
                                        📃 Plain Paper (with Logo)
                                    </button>
                                </div>
                            </div>

                            {paperMode === 'letterhead' && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>
                                        Header Space:
                                    </span>
                                    <div style={{ display: 'flex', alignItems: 'center' }}>
                                        <button
                                            type="button"
                                            onClick={() => handleHeaderSpaceChange(headerSpaceMm - 2)}
                                            style={{
                                                border: '1px solid #cbd5e1',
                                                background: '#f8fafc',
                                                color: '#0f172a',
                                                padding: '4px 8px',
                                                borderRadius: '6px 0 0 6px',
                                                cursor: 'pointer',
                                                fontWeight: 700
                                            }}
                                        >-</button>
                                        <span style={{
                                            padding: '4px 10px',
                                            borderTop: '1px solid #cbd5e1',
                                            borderBottom: '1px solid #cbd5e1',
                                            fontSize: '0.85rem',
                                            fontWeight: 700,
                                            minWidth: '48px',
                                            textAlign: 'center',
                                            background: '#fff',
                                            color: '#0f172a'
                                        }}>
                                            {headerSpaceMm} mm
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleHeaderSpaceChange(headerSpaceMm + 2)}
                                            style={{
                                                border: '1px solid #cbd5e1',
                                                background: '#f8fafc',
                                                color: '#0f172a',
                                                padding: '4px 8px',
                                                borderRadius: '0 6px 6px 0',
                                                cursor: 'pointer',
                                                fontWeight: 700
                                            }}
                                        >+</button>
                                    </div>
                                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                        (Leaves {headerSpaceMm}mm space for Ashu Laser Vision letterhead)
                                    </span>
                                </div>
                            )}
                        </div>

                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                onClick={() => setSelectedPayslipId(null)}
                                style={{
                                    fontSize: '0.8rem',
                                    padding: '6px 12px',
                                    borderRadius: '6px',
                                    background: '#f1f5f9',
                                    border: '1px solid #cbd5e1',
                                    color: '#475569',
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                }}
                            >
                                ✕ Hide
                            </button>
                            <button
                                onClick={() => window.print()}
                                style={{
                                    fontSize: '0.8rem',
                                    padding: '6px 16px',
                                    borderRadius: '6px',
                                    background: '#0d7377',
                                    border: 'none',
                                    color: '#fff',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                }}
                            >
                                🖨️ Print / Save PDF
                            </button>
                        </div>
                    </div>

                    <div id="payslip-printable">
                        <PayslipDetail 
                            payslip={{
                                ...selectedPayslip, 
                                employee_name: selectedPayslip.employees?.name || 'Employee',
                                device_user_id: selectedPayslip.employees?.device_user_id || selectedPayslip.employee_id.split('-')[0]
                            }} 
                            month={monthNames[new Date(selectedPayslip.period_start).getMonth()]}
                            year={new Date(selectedPayslip.period_start).getFullYear()}
                            fmt={fmt}
                            paperMode={paperMode}
                            headerSpaceMm={headerSpaceMm}
                        />
                    </div>
                </div>
            )}

            <style jsx global>{`
                @media print {
                    header, nav, button, select, input, label, div[style*="margin-bottom: 24px"],
                    .no-print, .letterhead-screen-guide {
                        display: none !important;
                    }
                    html, body {
                        background: #fff !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        width: 100% !important;
                        height: auto !important;
                    }
                    #payslip-printable {
                        display: block !important;
                        margin: 0 auto !important;
                        padding: 0 !important;
                        border: none !important;
                        box-shadow: none !important;
                        width: 100% !important;
                        max-width: 180mm !important;
                        page-break-inside: avoid !important;
                        break-inside: avoid !important;
                    }
                    #payslip-printable * {
                        color: #000 !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    @page {
                        size: A4 portrait;
                        margin: 0;
                    }
                }
            `}</style>
        </div>
    );
}

function PayslipDetail({ payslip, month, year, fmt, paperMode = 'letterhead', headerSpaceMm = 60 }) {
    const p = payslip;
    const companyName = getCompanyName(p.employee_name);
    const isShruti = p.employee_name && p.employee_name.toLowerCase().includes('shruti');
    const conveyance = p.calculation_details?.conveyance || 0;

    // Transparent breakdown: show full basic, deduct LOP + short hours separately
    const basicSalary = p.basic_salary || 0;
    const otPay = p.overtime_pay || 0;
    const pt = p.calculation_details?.pt_deduction || p.pt_deduction || 0;
    
    // PL Adjustment
    const plAdjustment = p.calculation_details?.pl_adjustment || p.pl_adjustment || 0;
    const unusedPlDays = p.calculation_details?.unused_pl_days || p.unused_pl_days || 0;
    
    // Use the stored calculation details if available
    const perDaySalary = p.calculation_details?.per_day_salary || p.per_day_salary || 0;
    const perHourRate = p.calculation_details?.per_hour_rate || p.per_hour_rate || 0;
    const totalDaySalary = p.calculation_details?.total_day_salary || p.total_day_salary || 0;

    const lopDeduction = (p.days_absent || 0) * perDaySalary;
    const totalGap = basicSalary - totalDaySalary;
    const shortHoursDeduction = Math.max(0, Math.round((totalGap - lopDeduction) * 100) / 100);

    const totalEarnings = basicSalary + otPay + conveyance + plAdjustment;
    const totalDeductions = lopDeduction + shortHoursDeduction + pt;
    const netPay = p.final_salary || Math.round((totalEarnings - totalDeductions) * 100) / 100;

    const paidLeavesCount = p.calculation_details?.paid_leaves_count || 0;

    const isLetterhead = paperMode === 'letterhead';

    const cellStyle = { padding: '5px 10px', borderBottom: '1px solid #ddd', fontSize: '12px', verticalAlign: 'top' };
    const labelStyle = { ...cellStyle, color: '#444', fontWeight: 500, width: '40%' };
    const valueStyle = { ...cellStyle, fontWeight: 600, color: '#111' };
    const headerBg = { background: '#f1f5f9', fontWeight: 700, padding: '6px 10px', fontSize: '12px', borderBottom: '1.5px solid #94a3b8', color: '#1e293b' };

    return (
        <div
            className="payslip-container"
            style={{
                width: '100%',
                maxWidth: '180mm',
                margin: '0 auto',
                fontFamily: "'Segoe UI', Arial, sans-serif",
                color: '#000',
                background: 'transparent',
                boxSizing: 'border-box',
                paddingTop: isLetterhead ? `${headerSpaceMm}mm` : '15mm',
                paddingBottom: isLetterhead ? '30mm' : '15mm',
            }}
        >
            {/* Visual Screen-Only Guide for Letterhead Mode */}
            {isLetterhead && (
                <div
                    className="no-print letterhead-screen-guide"
                    style={{
                        height: `${headerSpaceMm}mm`,
                        marginTop: `-${headerSpaceMm}mm`,
                        marginBottom: '0',
                        border: '2px dashed #94a3b8',
                        borderRadius: '8px 8px 0 0',
                        background: 'rgba(241, 245, 249, 0.5)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#64748b',
                        fontSize: '12px',
                        fontWeight: 600,
                        textAlign: 'center',
                        padding: '10px',
                        boxSizing: 'border-box',
                    }}
                >
                    <div style={{ fontSize: '14px', marginBottom: '4px' }}>📄 Pre-Printed Letterhead Space ({headerSpaceMm}mm)</div>
                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        Ashu Laser Vision Logo, Doctors & Hospital Affiliations Header
                    </div>
                    <div style={{ fontSize: '10px', color: '#0d7377', marginTop: '4px' }}>
                        (Blank in actual print so content starts neatly below letterhead)
                    </div>
                </div>
            )}

            {/* Main Payslip Box */}
            <div style={{ border: '1.5px solid #222', background: '#fff', boxSizing: 'border-box' }}>
                {/* Header Section */}
                {isLetterhead ? (
                    /* Letterhead Mode: Sleek, compact title bar without redundant logo */
                    <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 16px',
                        borderBottom: '1.5px solid #222',
                        background: '#f8fafc'
                    }}>
                        <div>
                            <span style={{ fontSize: '14px', fontWeight: 800, letterSpacing: '0.5px', textTransform: 'uppercase', color: '#0f172a' }}>
                                Salary Payslip
                            </span>
                            <span style={{ marginLeft: '10px', fontSize: '13px', fontWeight: 600, color: '#475569' }}>
                                — {month} {year}
                            </span>
                        </div>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            {companyName}
                        </div>
                    </div>
                ) : (
                    /* Plain Paper Mode: Full header with logo and clinic title */
                    <div style={{ display: 'flex', alignItems: 'center', padding: '20px 20px', borderBottom: '1.5px solid #222' }}>
                        <div style={{ width: '100px', height: '70px', marginRight: '20px', flexShrink: 0 }}>
                            <img src="/logo.png" alt="Logo" style={{ width: '100px', height: '70px', objectFit: 'contain' }} />
                        </div>
                        <div style={{ flex: 1 }}>
                            <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 800, letterSpacing: '1px', color: '#111' }}>{companyName}</h1>
                            <div style={{ marginTop: '6px', fontSize: '13px', fontWeight: 600, color: '#444', borderTop: '1px solid #999', paddingTop: '4px' }}>
                                Payslip for the Month of {month} {year}
                            </div>
                        </div>
                    </div>
                )}

                {/* Employee Details Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: '1.5px solid #222' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', borderRight: '1px solid #999' }}>
                        <tbody>
                            <tr><td style={labelStyle}>Employee Code</td><td style={valueStyle}>{p.device_user_id}</td></tr>
                            <tr><td style={labelStyle}>Employee Name</td><td style={valueStyle}>{p.employee_name}</td></tr>
                            <tr><td style={labelStyle}>Employment Type</td><td style={valueStyle}>Permanent</td></tr>
                            <tr><td style={labelStyle}>Shift Hours</td><td style={valueStyle}>{p.shift_hours || 8}h / day</td></tr>
                        </tbody>
                    </table>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <tbody>
                            <tr><td style={labelStyle}>Basic Salary</td><td style={valueStyle}>{fmt(basicSalary)}</td></tr>
                            <tr><td style={labelStyle}>Per Day Rate</td><td style={valueStyle}>{fmt(perDaySalary)}</td></tr>
                            <tr><td style={labelStyle}>Per Hour Rate</td><td style={valueStyle}>{fmt(perHourRate)}</td></tr>
                            <tr>
                                <td style={labelStyle}>Leaves / LOP</td>
                                <td style={valueStyle}>
                                    <span style={{ color: p.days_absent > 0 ? '#dc2626' : '#111' }}>{p.days_absent || 0} LOP</span>
                                    {paidLeavesCount > 0 && <span style={{ marginLeft: '8px', background: '#e0f2f1', color: '#00695c', padding: '1px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>{paidLeavesCount} Paid Leave</span>}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                {/* Earnings & Deductions - single table for perfect alignment */}
                <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '1.5px solid #222' }}>
                    <thead>
                        <tr>
                            <td style={headerBg}>Earnings</td>
                            <td style={{ ...headerBg, textAlign: 'right', borderRight: '1px solid #999' }}>Amount</td>
                            <td style={headerBg}>Deductions</td>
                            <td style={{ ...headerBg, textAlign: 'right' }}>Amount</td>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style={cellStyle}>Basic Salary</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, borderRight: '1px solid #999' }}>{fmt(basicSalary)}</td>
                            <td style={cellStyle}>LOP / Absent ({p.days_absent || 0} days × {fmt(perDaySalary)})</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, color: lopDeduction > 0 ? '#dc2626' : '#111' }}>{fmt(lopDeduction)}</td>
                        </tr>
                        <tr>
                            <td style={cellStyle}>Overtime ({(p.overtime_hours || 0).toFixed(1)}h × {fmt(perHourRate)})</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, borderRight: '1px solid #999' }}>{fmt(otPay)}</td>
                            <td style={cellStyle}>Short Hours Deduction</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, color: shortHoursDeduction > 0 ? '#dc2626' : '#111' }}>{fmt(shortHoursDeduction)}</td>
                        </tr>
                        <tr>
                            <td style={cellStyle}>Conveyance{conveyance > 0 ? ` (₹30 × ${p.days_present || 0} days)` : ''}</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, borderRight: '1px solid #999' }}>{fmt(conveyance)}</td>
                            <td style={cellStyle}>Professional Tax (PT)</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600 }}>{fmt(pt)}</td>
                        </tr>
                        <tr>
                            <td style={cellStyle}>PL Adjusted ({unusedPlDays} day)</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 600, borderRight: '1px solid #999' }}>{plAdjustment > 0 ? fmt(plAdjustment) : ''}</td>
                            <td style={{ ...cellStyle, height: '20px' }}></td>
                            <td style={cellStyle}></td>
                        </tr>
                    </tbody>
                    <tfoot>
                        <tr style={{ borderTop: '1.5px solid #222', background: '#f8fafc' }}>
                            <td style={{ ...cellStyle, fontWeight: 700, fontSize: '12px' }}>Total Earnings (in Rs.)</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 800, fontSize: '13px', borderRight: '1px solid #999' }}>{fmt(totalEarnings)}</td>
                            <td style={{ ...cellStyle, fontWeight: 700, fontSize: '12px' }}>Total Deductions (in Rs.)</td>
                            <td style={{ ...cellStyle, textAlign: 'right', fontWeight: 800, fontSize: '13px', color: '#dc2626' }}>{fmt(totalDeductions)}</td>
                        </tr>
                    </tfoot>
                </table>

                {/* Net Pay Row */}
                <div style={{ padding: '10px 16px', borderBottom: '1px solid #222', fontSize: '13px', background: '#fff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 600 }}>Net Pay for the Month (Total Earnings - Total Deductions):</span>
                        <span style={{ fontWeight: 800, fontSize: '17px', color: '#0d7377' }}>{fmt(netPay)}</span>
                    </div>
                </div>

                {/* Amount in Words */}
                <div style={{ padding: '8px 16px', borderBottom: '1.5px solid #222', fontSize: '11px', fontStyle: 'italic', color: '#334155', background: '#fafafa' }}>
                    {numberToWords(netPay)}
                </div>

                {/* Signatures */}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '24px 36px 16px', background: '#fff' }}>
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ borderTop: '1px solid #333', width: '160px', marginBottom: '4px' }}></div>
                        <div style={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>Employer Signature</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ borderTop: '1px solid #333', width: '160px', marginBottom: '4px' }}></div>
                        <div style={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>Employee Signature</div>
                    </div>
                </div>
            </div>

            {/* Visual Screen-Only Guide for Bottom Letterhead Footer */}
            {isLetterhead && (
                <div
                    className="no-print letterhead-screen-guide"
                    style={{
                        height: '28mm',
                        border: '2px dashed #94a3b8',
                        borderTop: 'none',
                        borderRadius: '0 0 8px 8px',
                        background: 'rgba(241, 245, 249, 0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#64748b',
                        fontSize: '11px',
                        fontWeight: 600,
                        textAlign: 'center',
                        padding: '6px',
                        boxSizing: 'border-box',
                    }}
                >
                    <div>
                        <div>📄 Pre-Printed Letterhead Footer Space (~28mm reserved)</div>
                        <div style={{ fontSize: '10px', color: '#94a3b8' }}>
                            Clinic Address: 701/2/3, Pearl Plaza, Opp. Andheri Station | Phone, Email & Website
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
