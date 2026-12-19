import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

// Default Render backend; overridden at runtime via remote config so host changes need no APK rebuild
const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://vcare-attendance-backend.onrender.com';
const REMOTE_CONFIG_URL = 'https://raw.githubusercontent.com/Naazkn13/biometric-attendance-system/Nuzhat/V-care/vcare_config.json';
const CACHED_URL_KEY = 'vcare_api_url';

export const api = axios.create({
  baseURL: DEFAULT_API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const resolveRemoteApiUrl = async () => {
  try {
    const cached = await SecureStore.getItemAsync(CACHED_URL_KEY);
    if (cached && cached.startsWith('http')) {
      api.defaults.baseURL = cached.replace(/\/+$/, '');
    }
  } catch {
    // Ignore SecureStore read errors
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${REMOTE_CONFIG_URL}?t=${Date.now()}`, {
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' },
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (typeof data?.api_url === 'string' && data.api_url.startsWith('http')) {
        const cleanUrl = data.api_url.replace(/\/+$/, '');
        api.defaults.baseURL = cleanUrl;
        await SecureStore.setItemAsync(CACHED_URL_KEY, cleanUrl).catch(() => {});
      }
    }
  } catch {
    // Offline or timeout — keep cached or DEFAULT_API_URL
  }
};

const configReady = resolveRemoteApiUrl();

api.interceptors.request.use(async (config) => {
  await configReady;
  config.baseURL = api.defaults.baseURL;
  const token = await SecureStore.getItemAsync('token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AUTH
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const login = async (username: string, password: string) => {
  const response = await api.post('/api/auth/login', { username, password });
  return response.data;
};

export const getMyProfile = async () => {
  const response = await api.get('/api/auth/me');
  return response.data;
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PUNCH LOG VIEWER API
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const getPunchesByDate = async (date?: string) => {
  const url = date ? `/api/attendance/punch-log/by-date?date=${date}` : '/api/attendance/punch-log/by-date';
  const response = await api.get(url);
  return response.data;
};

export const getPunchesByEmployee = async (employeeId: string, month: number, year: number) => {
  const response = await api.get(`/api/attendance/punch-log/by-employee?employee_id=${employeeId}&month=${month}&year=${year}`);
  return response.data;
};

export const getPunchesByEmployeeDate = async (employeeId: string, date: string) => {
  const response = await api.get(`/api/attendance/punch-log/by-employee-date?employee_id=${employeeId}&date=${date}`);
  return response.data;
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// EMPLOYEES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const getEmployees = async () => {
  const response = await api.get('/api/employees');
  return response.data;
};

export const createEmployee = async (payload: {
  name: string;
  device_user_id: string;
  basic_salary?: number;
  joining_date: string;
  is_active?: boolean;
}) => {
  const response = await api.post('/api/employees', payload);
  return response.data;
};

export const updateEmployee = async (
  employeeId: string,
  payload: {
    name?: string;
    device_user_id?: string;
    basic_salary?: number;
    is_active?: boolean;
  }
) => {
  const response = await api.put(`/api/employees/${employeeId}`, payload);
  return response.data;
};

export const deleteEmployee = async (employeeId: string) => {
  const response = await api.delete(`/api/employees/${employeeId}`);
  return response.data;
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// DEVICES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const getDevices = async () => {
  const response = await api.get('/api/devices');
  return response.data;
};

export const updateDevice = async (
  deviceId: string,
  payload: {
    device_name?: string;
    device_ip?: string;
    device_port?: number;
    is_active?: boolean;
  }
) => {
  const response = await api.put(`/api/devices/${deviceId}`, payload);
  return response.data;
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MANUAL USB / .DAT SYNC
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const uploadDatFile = async (
  file: { uri: string; name: string; mimeType?: string },
  deviceSn = 'NFZ8250200789'
) => {
  const formData = new FormData();
  formData.append('file', {
    uri: file.uri,
    name: file.name,
    type: file.mimeType || 'text/plain',
  } as any);
  formData.append('device_sn', deviceSn);

  const response = await api.post('/api/sync/upload-dat', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return response.data;
};
