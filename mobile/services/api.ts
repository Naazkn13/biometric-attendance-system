import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.0.184:8000';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync('token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Auth ──
export const login = async (username: string, password: string) => {
  const response = await api.post('/api/auth/login', { username, password });
  return response.data;
};

// ── Employee Portal ──
export const getMyProfile = async () => {
  const response = await api.get('/api/portal/my-profile');
  return response.data;
};

export const getMyAttendance = async (year: number, month: number) => {
  const response = await api.get(`/api/portal/my-attendance?year=${year}&month=${month}`);
  return response.data;
};

export const getMyPayslips = async (year?: number, month?: number) => {
  let url = '/api/portal/my-payslips';
  const params: string[] = [];
  if (year) params.push(`year=${year}`);
  if (month) params.push(`month=${month}`);
  if (params.length) url += '?' + params.join('&');
  const response = await api.get(url);
  return response.data;
};

export const getMyPayslipDetail = async (periodStart: string) => {
  const response = await api.get(`/api/portal/my-payslip/${periodStart}`);
  return response.data;
};

// ── Leaves (Employee) ──
export const getMyLeaves = async (year?: number, month?: number) => {
  let url = '/api/leaves/my-leaves';
  const params: string[] = [];
  if (year) params.push(`year=${year}`);
  if (month) params.push(`month=${month}`);
  if (params.length) url += '?' + params.join('&');
  const response = await api.get(url);
  return response.data;
};

export const getMyLeaveBalance = async (year: number, month: number) => {
  const response = await api.get(`/api/leaves/my-balance?year=${year}&month=${month}`);
  return response.data;
};

export const applyLeave = async (data: { leave_date: string, leave_end_date?: string, leave_type: string, reason: string }) => {
  const response = await api.post('/api/leaves/apply', data);
  return response.data;
};

// ── Admin ──
export const getEmployees = async () => {
  const response = await api.get('/api/employees');
  return response.data;
};

export const getTodayAttendance = async () => {
  const response = await api.get('/api/attendance/today');
  return response.data;
};

export const getAttendanceSessions = async (filters: { date_from?: string, date_to?: string, status?: string }) => {
  const response = await api.get('/api/attendance/sessions', { params: filters });
  return response.data;
};

// ── Leaves (Admin) ──
export const getPendingLeaves = async () => {
  const response = await api.get('/api/leaves/pending');
  return response.data;
};

export const getAllLeaves = async (year?: number, month?: number, status?: string) => {
  let url = '/api/leaves/all';
  const params: string[] = [];
  if (year) params.push(`year=${year}`);
  if (month) params.push(`month=${month}`);
  if (status) params.push(`status=${status}`);
  if (params.length) url += '?' + params.join('&');
  const response = await api.get(url);
  return response.data;
};

export const approveLeave = async (leaveId: string) => {
  const response = await api.post(`/api/leaves/${leaveId}/approve`);
  return response.data;
};

export const rejectLeave = async (leaveId: string, rejection_reason: string) => {
  const response = await api.post(`/api/leaves/${leaveId}/reject`, { rejection_reason });
  return response.data;
};

// ── Payslips (Admin) ──
export const getAllPayslips = async (year: number, month: number) => {
  const date_from = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const date_to = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const response = await api.get('/api/payroll', { params: { period_start: date_from, period_end: date_to, status: 'FINAL' } });
  return response.data;
};

// ── Corrections (Admin) ──
export const getOverrides = async () => {
  const response = await api.get('/api/overrides');
  return response.data;
};

export const createOverride = async (payload: any) => {
  const response = await api.post('/api/overrides', payload);
  return response.data;
};

export const deactivateOverride = async (overrideId: string) => {
  const response = await api.put(`/api/overrides/${overrideId}/deactivate`);
  return response.data;
};

export const getCorrectionLog = async () => {
  const response = await api.get('/api/corrections/log');
  return response.data;
};

// ── Holidays ──
export const getHolidays = async () => {
  const response = await api.get('/api/holidays/all');
  return response.data;
};

export const createHoliday = async (payload: { date: string, description: string }) => {
  const response = await api.post('/api/holidays', payload);
  return response.data;
};

export const updateHoliday = async (dateStr: string, payload: { description: string }) => {
  const response = await api.put(`/api/holidays/${dateStr}`, payload);
  return response.data;
};

export const deleteHoliday = async (dateStr: string) => {
  const response = await api.delete(`/api/holidays/${dateStr}`);
  return response.data;
};

// ── Attendance Triggers ──
export const triggerSessionBuilder = async () => {
  const response = await api.post('/api/attendance/trigger-session-builder');
  return response.data;
};

export const triggerAutoCheckout = async () => {
  const response = await api.post('/api/attendance/trigger-auto-checkout');
  return response.data;
};

// ── Devices ──
export const getDevices = async () => {
  const response = await api.get('/api/devices');
  return response.data;
};

export const toggleDevice = async (deviceId: string, isActive: boolean) => {
  const response = await api.put(`/api/devices/${deviceId}`, { is_active: isActive });
  return response.data;
};

// ── Payroll (Admin) ──
export const getPayrollRecords = async (year: number, month: number) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateFrom = `${year}-${pad(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const dateTo = `${year}-${pad(month)}-${pad(lastDay)}`;
  const response = await api.get('/api/payroll', { params: { period_start: dateFrom, period_end: dateTo } });
  return response.data;
};

export const calculateAllPayroll = async (periodStart: string, periodEnd: string) => {
  const response = await api.post('/api/payroll/calculate-all', null, {
    params: { period_start: periodStart, period_end: periodEnd },
  });
  return response.data;
};

export const calculateEmployeePayroll = async (employeeId: string, periodStart: string, periodEnd: string) => {
  const response = await api.post('/api/payroll/calculate', {
    employee_id: employeeId,
    period_start: periodStart,
    period_end: periodEnd,
  });
  return response.data;
};

export const finalizePayroll = async (payrollIds: string[] | string) => {
  const payload = Array.isArray(payrollIds)
    ? { payroll_ids: payrollIds }
    : { payroll_id: payrollIds, payroll_ids: [payrollIds] };
  const response = await api.post('/api/payroll/finalize', payload);
  return response.data;
};

// ── Notifications ──
export const getNotifications = async () => {
  const response = await api.get('/api/notifications/all', { params: { limit: 50 } });
  return response.data;
};

export const markNotificationRead = async (notificationId: string) => {
  const response = await api.post(`/api/notifications/${notificationId}/mark-read`);
  return response.data;
};

export const markAllNotificationsRead = async () => {
  const response = await api.post('/api/notifications/mark-all-read');
  return response.data;
};

export const getUnreadCount = async () => {
  const response = await api.get('/api/notifications/unread-count');
  return response.data.unread_count as number;
};

// ── Users / Access ──
export const getAdmins = async () => {
  const response = await api.get('/api/users/admins');
  return response.data;
};

export const createAdmin = async (username: string, password: string) => {
  const response = await api.post('/api/users/admins', { username, password });
  return response.data;
};

export const setEmployeePassword = async (employeeId: string, password: string) => {
  const response = await api.post(`/api/users/employees/${employeeId}/set-password`, { password });
  return response.data;
};

// ── Voice AI ──
export const logVoiceInteraction = async (data: any) => {
  const response = await api.post('/api/voice/log', data);
  return response.data;
};

// Upload DAT file (Admin Sync)
export const uploadSyncFile = async (uri: string, name?: string) => {
  const formData = new FormData();
  formData.append('file', {
    uri,
    name: name || 'manual_sync.dat',
    type: 'application/octet-stream',
  } as any);
  formData.append('device_sn', 'MANUAL_USB');

  const response = await api.post('/api/sync/upload-dat', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

