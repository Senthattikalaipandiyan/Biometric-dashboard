import type {
  AttendanceDataset,
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatusCode,
  DivisionNumber,
  WorkerCategory,
  WorkerShift,
} from '../types/attendance';
import {
  buildApprovalsFromRecords,
  buildDefaultUsers,
  calculateLopDays,
  calculateTotalDuration,
  DEFAULT_CLC_DATE,
  getDailyWageByCategory,
  getStatusLabel,
  normalizeCategory,
  normalizeDivision,
  normalizeEmployeeCode,
  normalizeGender,
  normalizeName,
  WORK_CATEGORIES,
} from '../utils/attendanceHelpers';

export const BASE_URL = (
  import.meta.env.VITE_BIOMETRIC_API_URL || 'https://tporjpmdb.ritrjpm.edu.in'
).replace(/\/+$/, '');

export const API_KEY = (import.meta.env.VITE_BIOMETRIC_API_KEY || '').trim();

export function getCurrentMonthLogsTable(now = new Date()): string {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  return `DeviceLogs_${month}_${year}`;
}

export const DEVICE_LOGS_TABLE = (
  import.meta.env.VITE_BIOMETRIC_LOGS_TABLE || getCurrentMonthLogsTable()
).trim();

const API_FETCH_BASE = BASE_URL.includes('tporjpmdb.ritrjpm.edu.in')
  ? '/biometric-api'
  : BASE_URL;

const REQUEST_TIMEOUT_MS = 15000;
const CATEGORY_OVERRIDES_STORAGE_KEY = 'biometric_worker_category_overrides_v1';
const LAST_CACHED_DATASET_KEY = 'biometric_last_cached_dataset';

function readCategoryOverrides(): Record<string, WorkerCategory> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CATEGORY_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const valid: Record<string, WorkerCategory> = {};
    for (const [code, value] of Object.entries(parsed)) {
      if (WORK_CATEGORIES.includes(value as WorkerCategory)) {
        valid[code] = value as WorkerCategory;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function saveCategoryOverride(
  employeeCode: string,
  category: WorkerCategory
): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readCategoryOverrides();
    current[employeeCode] = category;
    const stripped = employeeCode.replace(/^0+/, '');
    if (stripped) {
      current[stripped] = category;
    }
    window.localStorage.setItem(
      CATEGORY_OVERRIDES_STORAGE_KEY,
      JSON.stringify(current)
    );
  } catch {
    // Ignore storage write failures in restricted environments
  }
}

function resolveWorkerCategory(
  paddedCode: string,
  rawCode: string,
  dbDesignation: unknown,
  overrides: Record<string, WorkerCategory>
): { rawDesignation: string; category: WorkerCategory } {
  const override = overrides[paddedCode] ?? overrides[rawCode];
  if (override) {
    return { rawDesignation: override, category: override };
  }
  const rawDesignation =
    String(dbDesignation ?? '').trim() || 'Sanitary Worker';
  return {
    rawDesignation,
    category: normalizeCategory(rawDesignation),
  };
}

function saveCachedDataset(dataset: AttendanceDataset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LAST_CACHED_DATASET_KEY,
      JSON.stringify(dataset)
    );
  } catch {
    // Ignore localStorage quota/restriction errors
  }
}

function loadCachedDataset(): AttendanceDataset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_CACHED_DATASET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AttendanceDataset>;
    if (!Array.isArray(parsed.records) || parsed.records.length === 0) {
      return null;
    }
    const overrides = readCategoryOverrides();
    const records = parsed.records.map((rec) => {
      const override = overrides[rec.employee_code];
      if (!override) return rec;
      const dailyWage = getDailyWageByCategory(override);
      return {
        ...rec,
        category: override,
        raw_designation: override,
        daily_wage_inr: dailyWage,
        daily_lop_deduction_inr: Math.round(rec.lop_days * dailyWage),
      };
    });
    const users =
      Array.isArray(parsed.users) && parsed.users.length > 0
        ? parsed.users
        : buildDefaultUsers();
    const monthlyApprovals = buildApprovalsFromRecords(records);
    const availableDates = Array.isArray(parsed.availableDates)
      ? parsed.availableDates
      : Array.from(new Set(records.map((r) => r.date))).sort((a, b) =>
          b.localeCompare(a)
        );
    const availableDivisions = Array.isArray(parsed.availableDivisions)
      ? parsed.availableDivisions
      : Array.from(new Set(records.map((r) => r.division))).sort(
          (a, b) => a - b
        );
    return {
      users,
      records,
      monthlyApprovals,
      latestDate: parsed.latestDate ?? availableDates[0] ?? DEFAULT_CLC_DATE,
      availableDates:
        availableDates.length > 0 ? availableDates : [DEFAULT_CLC_DATE],
      availableDivisions,
      syncedAt: parsed.syncedAt ?? 'Cached',
      sourceFile: parsed.sourceFile ?? `${BASE_URL}/tables/${DEVICE_LOGS_TABLE}`,
      dataSourceMode: 'excel',
      dataSourceMessage: 'Showing cached/offline data (Live API timed out)',
    };
  } catch {
    return null;
  }
}

function buildOfflineDefaultDataset(statusMessage: string): AttendanceDataset {
  const overrides = readCategoryOverrides();
  const sampleDate = new Date().toISOString().slice(0, 10) || DEFAULT_CLC_DATE;
  const seedWorkers: {
    code: string;
    division: DivisionNumber;
    name: string;
    category: WorkerCategory;
    gender: 'Male' | 'Female';
    inTime: string;
    outTime: string;
    method: AttendanceMethod;
    status: AttendanceStatusCode;
  }[] = [
    { code: '100101', division: 1, name: 'M. Selvam', category: 'Sanitary Worker', gender: 'Male', inTime: '06:02 AM', outTime: '02:04 PM', method: 'Finger', status: 'P' },
    { code: '100102', division: 1, name: 'P. Lakshmi', category: 'Sanitary Worker', gender: 'Female', inTime: '06:28 AM', outTime: '02:01 PM', method: 'Face', status: 'LATE' },
    { code: '100201', division: 2, name: 'R. Karthik', category: 'Driver', gender: 'Male', inTime: '06:00 AM', outTime: '02:05 PM', method: 'Finger', status: 'P' },
    { code: '100301', division: 3, name: 'K. Mariappan', category: 'Supervisor', gender: 'Male', inTime: '05:58 AM', outTime: '02:10 PM', method: 'Face', status: 'P' },
    { code: '100401', division: 4, name: 'S. Devi', category: 'Sanitary Worker', gender: 'Female', inTime: '--:--', outTime: '--:--', method: '--', status: 'L' },
    { code: '100501', division: 5, name: 'A. Murugan', category: 'Driver', gender: 'Male', inTime: '06:04 AM', outTime: '--:--', method: 'Finger', status: 'P' },
    { code: '100601', division: 6, name: 'V. Meena', category: 'Sanitary Worker', gender: 'Female', inTime: '--:--', outTime: '--:--', method: '--', status: 'LOP' },
    { code: '100701', division: 7, name: 'T. Arumugam', category: 'Sanitary Worker', gender: 'Male', inTime: '06:01 AM', outTime: '02:02 PM', method: 'Face', status: 'P' },
  ];

  const records: AttendanceRecord[] = seedWorkers.map((w, idx) => {
    const category = overrides[w.code] ?? w.category;
    const dailyWage = getDailyWageByCategory(category);
    const lopDays = calculateLopDays(w.status);
    return {
      s_no: idx + 1,
      employee_code: w.code,
      division: w.division,
      name: w.name,
      category,
      gender: w.gender,
      date: sampleDate,
      in_time: w.inTime,
      out_time: w.outTime,
      attendance_method: w.method,
      total_duration: calculateTotalDuration(w.inTime, w.outTime),
      log_id: `OFFLINE-${w.code}`,
      shift: 'Shift A',
      raw_designation: category,
      status_code: w.status,
      status_label: getStatusLabel(w.status),
      daily_wage_inr: dailyWage,
      lop_days: lopDays,
      daily_lop_deduction_inr: Math.round(lopDays * dailyWage),
      verified_by: 'Offline Cache',
      remarks: 'Offline fallback record (live server unreachable)',
    };
  });

  return {
    users: buildDefaultUsers(),
    records,
    monthlyApprovals: buildApprovalsFromRecords(records),
    latestDate: sampleDate,
    availableDates: [sampleDate],
    availableDivisions: [1, 2, 3, 4, 5, 6, 7],
    syncedAt: 'Offline',
    sourceFile: 'Local Cache / Offline Fallback',
    dataSourceMode: 'excel',
    dataSourceMessage: statusMessage,
  };
}

interface EttlEmployeeRow {
  EmployeeId: number;
  EmployeeName?: string | null;
  EmployeeCode?: string | null;
  EmployeeCodeInDevice?: string | null;
  Gender?: string | null;
  DepartmentId?: number | null;
  Designation?: string | null;
  Division?: string | number | null;
  ContactNo?: string | null;
  Status?: string | null;
}

interface EttlDeviceRow {
  DeviceId: number;
  DeviceFName?: string | null;
  DeviceSName?: string | null;
  SerialNumber?: string | null;
  DeviceLocation?: string | null;
}

interface EttlDepartmentRow {
  DepartmentId: number;
  DepartmentFName?: string | null;
  DepartmentSName?: string | null;
}

interface EttlDeviceLogRow {
  DeviceLogId: number;
  DeviceId: number;
  UserId?: string | number | null;
  LogDate: string;
  C1?: string | null;
  C5?: string | number | null;
}

function isConfiguredApiKey(key: string): boolean {
  return Boolean(key && key !== 'your_api_key_here');
}

function parseIsoWallClock(isoDateTime: string): {
  date: string;
  time12: string;
  minutesOfDay: number;
} {
  const match = String(isoDateTime ?? '').match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/
  );
  if (!match) {
    return { date: DEFAULT_CLC_DATE, time12: '--:--', minutesOfDay: 0 };
  }
  const date = match[1];
  const h24 = Number(match[2]);
  const mins = Number(match[3]);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const time12 = `${String(h12).padStart(2, '0')}:${String(mins).padStart(
    2,
    '0'
  )} ${period}`;
  return { date, time12, minutesOfDay: h24 * 60 + mins };
}

function mapVerifyCodeToMethod(c5: unknown): AttendanceMethod {
  const code = Number(String(c5 ?? '').trim());
  if (code >= 15 && code <= 20) {
    return 'Face';
  }
  return 'Finger';
}

function inferShiftFromMinutes(minutesOfDay: number): WorkerShift {
  if (minutesOfDay >= 22 * 60 || minutesOfDay < 6 * 60) return 'Shift C';
  if (minutesOfDay >= 14 * 60) return 'Shift B';
  return 'Shift A';
}

const DEVICE_ID_TO_DIVISION: Record<number, DivisionNumber> = {
  20: 1,
  24: 2,
  22: 3,
  23: 4,
  26: 5,
  25: 6,
  21: 7,
};

const DEVICE_NAME_RULES: { pattern: RegExp; division: DivisionNumber }[] = [
  { pattern: /municipality/i, division: 7 },
  { pattern: /division\s*1\b/i, division: 1 },
  { pattern: /division\s*2\b/i, division: 2 },
  { pattern: /division\s*3\b/i, division: 3 },
  { pattern: /division\s*4\b/i, division: 4 },
  { pattern: /division\s*5\b/i, division: 5 },
  { pattern: /division\s*6\b/i, division: 6 },
];

function resolveDivision(
  emp: EttlEmployeeRow | undefined,
  device: EttlDeviceRow | undefined,
  dept: EttlDepartmentRow | undefined
): DivisionNumber {
  if (device && DEVICE_ID_TO_DIVISION[device.DeviceId]) {
    return DEVICE_ID_TO_DIVISION[device.DeviceId];
  }

  const deviceText = `${device?.DeviceFName ?? ''} ${device?.DeviceSName ?? ''} ${
    device?.DeviceLocation ?? ''
  }`;
  const matchedRule = DEVICE_NAME_RULES.find((rule) =>
    rule.pattern.test(deviceText)
  );
  if (matchedRule) {
    return matchedRule.division;
  }
  if (/[1-7]/.test(deviceText)) {
    return normalizeDivision(deviceText, 1);
  }
  if (
    emp?.Division !== null &&
    emp?.Division !== undefined &&
    String(emp.Division).trim() !== ''
  ) {
    return normalizeDivision(emp.Division, 1);
  }
  const deptText = `${dept?.DepartmentFName ?? ''} ${dept?.DepartmentSName ?? ''}`;
  if (/[1-7]/.test(deptText)) {
    return normalizeDivision(deptText, 1);
  }
  return 1;
}

class BiometricApiService {
  private getHeaders(): HeadersInit {
    return {
      'X-API-Key': API_KEY,
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS
    );

    try {
      const response = await fetch(`${API_FETCH_BASE}${path}`, {
        ...init,
        headers: {
          ...this.getHeaders(),
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(
          `Database API ${path} returned HTTP ${response.status}${
            errBody ? `: ${errBody}` : ''
          }`
        );
      }

      return (await response.json()) as T;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async runQuery<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    const data = await this.requestJson<{ rows?: T[] }>('/query', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
    return Array.isArray(data.rows) ? data.rows : [];
  }

  async updateWorkerCategory(
    employeeCode: string,
    newCategory: WorkerCategory
  ): Promise<{ persistedToDb: boolean; errorMessage?: string }> {
    if (!WORK_CATEGORIES.includes(newCategory)) {
      throw new Error(`Unsupported work category: ${newCategory}`);
    }

    const trimmedCode = String(employeeCode ?? '').trim();
    const paddedCode = normalizeEmployeeCode(trimmedCode, 0);
    const numericCode = trimmedCode.replace(/^0+/, '') || paddedCode;

    // Persist locally first so category changes survive refreshes even if API is read-only
    saveCategoryOverride(paddedCode, newCategory);

    if (!isConfiguredApiKey(API_KEY)) {
      return {
        persistedToDb: false,
        errorMessage: 'API key missing; saved to local overrides.',
      };
    }

    const esc = (val: string) => val.replace(/'/g, "''");
    const sql = `UPDATE Employees SET Designation = '${esc(
      newCategory
    )}' WHERE EmployeeCode = '${esc(paddedCode)}' OR EmployeeCodeInDevice = '${esc(
      paddedCode
    )}' OR EmployeeCode = '${esc(numericCode)}' OR EmployeeCodeInDevice = '${esc(
      numericCode
    )}'`;

    try {
      await this.runQuery(sql);
      return { persistedToDb: true };
    } catch (err) {
      return {
        persistedToDb: false,
        errorMessage:
          err instanceof Error ? err.message : 'Database update failed',
      };
    }
  }

  private async fetchDeviceLogRows(
    activeLogTable: string
  ): Promise<EttlDeviceLogRow[]> {
    try {
      const primaryRes = await this.requestJson<{ rows?: EttlDeviceLogRow[] }>(
        `/tables/${encodeURIComponent(activeLogTable)}?limit=2500`
      );
      return primaryRes.rows ?? [];
    } catch {
      const fallbackRes = await this.requestJson<{ rows?: EttlDeviceLogRow[] }>(
        `/tables/${encodeURIComponent(activeLogTable)}?limit=1000`
      );
      return fallbackRes.rows ?? [];
    }
  }

  private async fetchEmployeeRows(): Promise<EttlEmployeeRow[]> {
    // Select lightweight columns via /query first to avoid downloading multi-MB binary photo blobs
    const sql =
      'SELECT TOP 500 EmployeeId, EmployeeName, EmployeeCode, EmployeeCodeInDevice, Gender, DepartmentId, Designation, Division, ContactNo, Status FROM Employees';
    try {
      return await this.runQuery<EttlEmployeeRow>(sql);
    } catch {
      const fallbackRes = await this.requestJson<{ rows?: EttlEmployeeRow[] }>(
        '/tables/Employees?limit=500'
      );
      return fallbackRes.rows ?? [];
    }
  }

  getInitialDataset(): AttendanceDataset {
    const cached = loadCachedDataset();
    if (cached) {
      return {
        ...cached,
        dataSourceMessage: 'Showing cached data while syncing live database...',
      };
    }
    return buildOfflineDefaultDataset(
      'Showing offline default data while syncing live database...'
    );
  }

  async fetchLiveAttendance(): Promise<AttendanceDataset> {
    if (!isConfiguredApiKey(API_KEY)) {
      throw new Error(
        'VITE_BIOMETRIC_API_KEY is missing or set to a placeholder (.env.local locally or Vercel Environment Variables in production)'
      );
    }

    const activeLogTable = (
      import.meta.env.VITE_BIOMETRIC_LOGS_TABLE || getCurrentMonthLogsTable()
    ).trim();

    // Fetch latest punch logs (?limit=2000 -> ?limit=1000 fallback) + master tables
    const [rawDeviceLogs, employees, devicesRes, departmentsRes] =
      await Promise.all([
        this.fetchDeviceLogRows(activeLogTable),
        this.fetchEmployeeRows(),
        this.requestJson<{ rows?: EttlDeviceRow[] }>('/tables/Devices?limit=200'),
        this.requestJson<{ rows?: EttlDepartmentRow[] }>(
          '/tables/Departments?limit=100'
        ),
      ]);

    const devices = devicesRes.rows ?? [];
    const departments = departmentsRes.rows ?? [];
    const categoryOverrides = readCategoryOverrides();

    const deviceMap = new Map<number, EttlDeviceRow>();
    for (const d of devices) {
      deviceMap.set(d.DeviceId, d);
    }

    const deptMap = new Map<number, EttlDepartmentRow>();
    for (const dept of departments) {
      deptMap.set(dept.DepartmentId, dept);
    }

    const empByCode = new Map<string, EttlEmployeeRow>();
    for (const emp of employees) {
      const code = String(
        emp.EmployeeCodeInDevice ?? emp.EmployeeCode ?? emp.EmployeeId
      ).trim();
      empByCode.set(code, emp);
      if (emp.EmployeeCode) {
        empByCode.set(String(emp.EmployeeCode).trim(), emp);
      }
    }

    // Group device punches by (UserId, Date)
    const punchesByUserDate = new Map<string, EttlDeviceLogRow[]>();
    const allDatesSet = new Set<string>();

    for (const log of rawDeviceLogs) {
      const userId = String(log.UserId ?? '').trim();
      if (!userId) continue;
      const { date } = parseIsoWallClock(log.LogDate);
      allDatesSet.add(date);
      const key = `${userId}__${date}`;
      const bucket = punchesByUserDate.get(key) ?? [];
      bucket.push(log);
      punchesByUserDate.set(key, bucket);
    }

    const sortedDates = Array.from(allDatesSet).sort((a, b) =>
      b.localeCompare(a)
    );
    const latestDate = sortedDates[0] ?? DEFAULT_CLC_DATE;

    const records: AttendanceRecord[] = [];
    let serial = 1;
    const matchedCodesOnLatestDate = new Set<string>();

    // 1. Live punch records from configured logs table merged with Employees/Devices/Departments
    for (const [key, dayPunches] of punchesByUserDate.entries()) {
      const [userId, date] = key.split('__');

      dayPunches.sort((a, b) => a.LogDate.localeCompare(b.LogDate));
      const firstPunch = dayPunches[0];
      const lastPunch = dayPunches[dayPunches.length - 1];

      const firstWall = parseIsoWallClock(firstPunch.LogDate);
      const lastWall = parseIsoWallClock(lastPunch.LogDate);

      const inTime = firstWall.time12;
      const hasSeparateOut =
        dayPunches.length > 1 &&
        lastWall.minutesOfDay !== firstWall.minutesOfDay;
      const outTime = hasSeparateOut ? lastWall.time12 : '--:--';

      const emp = empByCode.get(userId);
      const device = deviceMap.get(firstPunch.DeviceId);
      const dept = emp?.DepartmentId ? deptMap.get(emp.DepartmentId) : undefined;

      const paddedCode = normalizeEmployeeCode(
        emp?.EmployeeCode ?? userId,
        100000 + serial
      );

      if (date === latestDate) {
        matchedCodesOnLatestDate.add(userId);
        matchedCodesOnLatestDate.add(paddedCode);
      }

      const division = resolveDivision(emp, device, dept);
      const name = normalizeName(emp?.EmployeeName) || `Employee #${userId}`;
      const { rawDesignation, category } = resolveWorkerCategory(
        paddedCode,
        userId,
        emp?.Designation,
        categoryOverrides
      );
      const gender = normalizeGender(emp?.Gender);
      const method = mapVerifyCodeToMethod(lastPunch.C5 ?? firstPunch.C5);
      const totalDuration = calculateTotalDuration(inTime, outTime);
      const statusCode: AttendanceStatusCode = 'P';
      const dailyWage = getDailyWageByCategory(category);
      const lopDays = calculateLopDays(statusCode);

      records.push({
        s_no: serial,
        employee_code: paddedCode,
        division,
        name,
        category,
        gender,
        date,
        in_time: inTime,
        out_time: outTime,
        attendance_method: method,
        total_duration: totalDuration,
        log_id: `DB-${firstPunch.DeviceLogId}-${userId}`,
        shift: inferShiftFromMinutes(firstWall.minutesOfDay),
        raw_designation: rawDesignation,
        cell_number: emp?.ContactNo ? String(emp.ContactNo).trim() : undefined,
        status_code: statusCode,
        status_label: getStatusLabel(statusCode),
        daily_wage_inr: dailyWage,
        lop_days: lopDays,
        daily_lop_deduction_inr: Math.round(lopDays * dailyWage),
        verified_by: device?.DeviceFName?.trim() || 'Biometric Device',
        remarks: `${dayPunches.length} device punch(es) via ${
          device?.DeviceFName?.trim() || `Device #${firstPunch.DeviceId}`
        }`,
      });

      serial++;
    }

    // 2. Include Employees from API without punches on latestDate as Absent (Loss of Pay)
    for (const emp of employees) {
      const rawUserCode = String(
        emp.EmployeeCodeInDevice ?? emp.EmployeeCode ?? emp.EmployeeId
      ).trim();
      const paddedCode = normalizeEmployeeCode(
        emp.EmployeeCode ?? rawUserCode,
        100000 + serial
      );
      if (
        matchedCodesOnLatestDate.has(rawUserCode) ||
        matchedCodesOnLatestDate.has(paddedCode)
      ) {
        continue;
      }

      const dept = emp.DepartmentId ? deptMap.get(emp.DepartmentId) : undefined;
      const division = resolveDivision(emp, undefined, dept);
      const { rawDesignation, category } = resolveWorkerCategory(
        paddedCode,
        rawUserCode,
        emp.Designation,
        categoryOverrides
      );
      const gender = normalizeGender(emp.Gender);
      const dailyWage = getDailyWageByCategory(category);

      records.push({
        s_no: serial,
        employee_code: paddedCode,
        division,
        name: normalizeName(emp.EmployeeName) || `Employee #${rawUserCode}`,
        category,
        gender,
        date: latestDate,
        in_time: '--:--',
        out_time: '--:--',
        attendance_method: '--',
        total_duration: '--',
        log_id: `DB-ABS-${emp.EmployeeId}`,
        shift: 'Shift A',
        raw_designation: rawDesignation,
        cell_number: emp.ContactNo ? String(emp.ContactNo).trim() : undefined,
        status_code: 'LOP',
        status_label: getStatusLabel('LOP'),
        daily_wage_inr: dailyWage,
        lop_days: 1.0,
        daily_lop_deduction_inr: dailyWage,
        verified_by: 'Pending',
        remarks: `No punch found in ${activeLogTable} on ${latestDate}`,
      });

      serial++;
    }

    const users = buildDefaultUsers();
    const monthlyApprovals = buildApprovalsFromRecords(records);
    const availableDates = Array.from(
      new Set(records.map((r) => r.date))
    ).sort((a, b) => b.localeCompare(a));
    const availableDivisions = Array.from(
      new Set(records.map((r) => r.division))
    ).sort((a, b) => a - b);

    const dataset: AttendanceDataset = {
      users,
      records,
      monthlyApprovals,
      latestDate: availableDates[0] ?? DEFAULT_CLC_DATE,
      availableDates:
        availableDates.length > 0 ? availableDates : [DEFAULT_CLC_DATE],
      availableDivisions,
      syncedAt: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      sourceFile: `${BASE_URL}/tables/${activeLogTable}`,
      dataSourceMode: 'api',
      dataSourceMessage: `Connected to Database (${BASE_URL} • ${activeLogTable}) — ${records.length} attendance rows loaded from ${rawDeviceLogs.length} device punches`,
    };

    saveCachedDataset(dataset);
    return dataset;
  }

  async fetchAttendanceWithFallback(): Promise<AttendanceDataset> {
    try {
      return await this.fetchLiveAttendance();
    } catch {
      const cached = loadCachedDataset();
      if (cached) {
        return {
          ...cached,
          dataSourceMode: 'excel',
          dataSourceMessage: 'Showing cached/offline data (Live API timed out)',
        };
      }

      return buildOfflineDefaultDataset(
        'Showing cached/offline data (Live API timed out)'
      );
    }
  }

  createEmptyErrorDataset(errorMessage: string): AttendanceDataset {
    return {
      users: buildDefaultUsers(),
      records: [],
      monthlyApprovals: [],
      latestDate: DEFAULT_CLC_DATE,
      availableDates: [DEFAULT_CLC_DATE],
      availableDivisions: [],
      syncedAt: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      sourceFile: BASE_URL,
      dataSourceMode: 'error',
      dataSourceMessage: errorMessage,
    };
  }
}

export const biometricApiService = new BiometricApiService();
