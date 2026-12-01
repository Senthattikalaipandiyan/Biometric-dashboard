import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AttendanceDataset,
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatusCode,
  AttendanceStatusLabel,
  DivisionNumber,
  UserRoleRecord,
} from '../types/attendance';
import {
  ALL_DIVISIONS,
  formatDisplayDate,
  parseTimeToMinutes,
} from '../utils/attendanceHelpers';

export type ReportPeriodType = 'daily' | 'weekly' | 'monthly';
export type ReportDivisionScope = 'ALL' | DivisionNumber;

export interface AttendanceReportQuery {
  period: ReportPeriodType;
  dailyDate: string;
  weekStart: string;
  weekEnd: string;
  monthValue: string; // YYYY-MM
  divisionScope: ReportDivisionScope;
  categoryFilter: string; // 'ALL' | WorkerCategory
  searchQuery: string;
}

export interface DailyReportRow {
  s_no: number;
  employee_code: string;
  division: DivisionNumber;
  name: string;
  category: string;
  in_time: string;
  out_time: string;
  total_duration: string;
  attendance_method: AttendanceMethod;
  status_code: AttendanceStatusCode;
  status_label: AttendanceStatusLabel;
}

export interface PeriodSummaryReportRow {
  s_no: number;
  employee_code: string;
  division: DivisionNumber;
  name: string;
  category: string;
  working_days: number;
  present_days: number;
  late_days: number;
  approved_leave_days: number;
  absent_lop_days: number;
  total_hours_worked: string;
  attendance_pct: number;
}

export interface ReportDivisionBreakdown {
  division: DivisionNumber;
  label: string;
  totalWorkers: number;
  presentCount: number;
  lateCount: number;
  approvedLeaveCount: number;
  absentLopCount: number;
  attendanceRatePct: number;
}

export interface ReportKpis {
  totalWorkers: number;
  totalPresentDaysOrPunches: number;
  latePunchIns: number;
  absentLopCount: number;
  approvedLeaveCount: number;
  absentAndLeaveTotal: number;
}

export interface GeneratedAttendanceReport {
  period: ReportPeriodType;
  periodTitle: string;
  periodDisplay: string;
  divisionLabel: string;
  categoryLabel: string;
  fileBaseName: string;
  isAllDivisions: boolean;
  kpis: ReportKpis;
  divisionBreakdown: ReportDivisionBreakdown[];
  dailyRows: DailyReportRow[];
  summaryRows: PeriodSummaryReportRow[];
}

export interface MonthOption {
  value: string; // YYYY-MM
  label: string; // November 2026
  shortLabel: string; // Nov-2026
}

const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMonthLabel(monthValue: string): {
  label: string;
  shortLabel: string;
} {
  const match = monthValue.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    return { label: monthValue, shortLabel: monthValue };
  }
  const year = match[1];
  const idx = Number(match[2]) - 1;
  const fullName = MONTH_FULL_NAMES[idx] ?? match[2];
  const shortName = MONTH_SHORT_NAMES[idx] ?? match[2];
  return {
    label: `${fullName} ${year}`,
    shortLabel: `${shortName}-${year}`,
  };
}

export function getAvailableMonths(
  records: AttendanceRecord[],
  latestDate: string
): MonthOption[] {
  const monthSet = new Set<string>();
  const addDateMonth = (isoDate: string) => {
    if (/^\d{4}-\d{2}/.test(isoDate)) {
      monthSet.add(isoDate.slice(0, 7));
    }
  };
  addDateMonth(latestDate);
  addDateMonth('2026-11-30');
  for (const rec of records) {
    addDateMonth(rec.date);
  }
  return Array.from(monthSet)
    .sort((a, b) => b.localeCompare(a))
    .map((value) => ({
      value,
      ...formatMonthLabel(value),
    }));
}

export function getDefaultWeekRange(anchorIsoDate: string): {
  startDate: string;
  endDate: string;
} {
  const match = anchorIsoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date(Date.UTC(2026, 10, 30));
  const endDate = base.toISOString().slice(0, 10);
  const startObj = new Date(base.getTime() - 6 * 24 * 60 * 60 * 1000);
  const startDate = startObj.toISOString().slice(0, 10);
  return { startDate, endDate };
}

function computeWorkedMinutes(inTime: string, outTime: string): number {
  const inMins = parseTimeToMinutes(inTime);
  const outMins = parseTimeToMinutes(outTime);
  if (inMins === null || outMins === null) return 0;
  let diff = outMins - inMins;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

function formatTotalHours(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0h 00m';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function formatMethodText(method: AttendanceMethod): string {
  if (method === 'Face') return 'Face Scan';
  if (method === 'Finger') return 'Fingerprint';
  return '--';
}

function formatGeneratedTimestamp(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${dd}-${mm}-${yyyy}, ${timeStr}`;
}

export function buildAttendanceReportData(
  dataset: AttendanceDataset,
  query: AttendanceReportQuery
): GeneratedAttendanceReport {
  const q = query.searchQuery.trim().toLowerCase();

  // 1. Filter by division, work category, and search query
  const scopedRecords = dataset.records.filter((rec) => {
    const divOk =
      query.divisionScope === 'ALL' || rec.division === query.divisionScope;
    const catOk =
      query.categoryFilter === 'ALL' || rec.category === query.categoryFilter;
    const queryOk =
      !q ||
      rec.name.toLowerCase().includes(q) ||
      rec.employee_code.toLowerCase().includes(q) ||
      `division ${rec.division}`.includes(q) ||
      rec.category.toLowerCase().includes(q);
    return divOk && catOk && queryOk;
  });

  // 2. Filter by selected period (Daily / Weekly / Monthly)
  const periodRecords = scopedRecords.filter((rec) => {
    if (query.period === 'daily') {
      return rec.date === query.dailyDate;
    }
    if (query.period === 'weekly') {
      const start =
        query.weekStart <= query.weekEnd ? query.weekStart : query.weekEnd;
      const end =
        query.weekStart <= query.weekEnd ? query.weekEnd : query.weekStart;
      return rec.date >= start && rec.date <= end;
    }
    return rec.date.startsWith(query.monthValue);
  });

  // 3. Period titles, display text, and Indian administrative filename
  const divFileSlug =
    query.divisionScope === 'ALL'
      ? 'AllDivisions'
      : `Div${query.divisionScope}`;
  const divisionLabel =
    query.divisionScope === 'ALL'
      ? 'All Divisions (1–7 Consolidated)'
      : `Division ${query.divisionScope}`;
  const categoryLabel =
    query.categoryFilter === 'ALL' ? 'All Categories' : query.categoryFilter;

  let periodTitle = 'Daily Attendance Report';
  let periodDisplay = formatDisplayDate(query.dailyDate);
  let periodFileSlug = formatDisplayDate(query.dailyDate);

  if (query.period === 'weekly') {
    const start =
      query.weekStart <= query.weekEnd ? query.weekStart : query.weekEnd;
    const end =
      query.weekStart <= query.weekEnd ? query.weekEnd : query.weekStart;
    periodTitle = 'Weekly Attendance Report';
    periodDisplay = `${formatDisplayDate(start)} to ${formatDisplayDate(end)}`;
    periodFileSlug = `${formatDisplayDate(start)}_to_${formatDisplayDate(end)}`;
  } else if (query.period === 'monthly') {
    const monthMeta = formatMonthLabel(query.monthValue);
    periodTitle = 'Monthly Attendance Report';
    periodDisplay = monthMeta.label;
    periodFileSlug = monthMeta.shortLabel;
  }

  const periodSlug =
    query.period === 'daily'
      ? 'Daily'
      : query.period === 'weekly'
      ? 'Weekly'
      : 'Monthly';
  const fileBaseName = `Rajapalayam_Attendance_${periodSlug}_${divFileSlug}_${periodFileSlug}`;

  // 4. Build Daily rows
  const sortedDaily = [...periodRecords].sort((a, b) =>
    a.division !== b.division
      ? a.division - b.division
      : a.employee_code.localeCompare(b.employee_code)
  );
  const dailyRows: DailyReportRow[] = sortedDaily.map((rec, idx) => ({
    s_no: idx + 1,
    employee_code: rec.employee_code,
    division: rec.division,
    name: rec.name,
    category: rec.category,
    in_time: rec.in_time,
    out_time: rec.out_time,
    total_duration: rec.total_duration,
    attendance_method: rec.attendance_method,
    status_code: rec.status_code,
    status_label: rec.status_label,
  }));

  // 5. Build Weekly / Monthly aggregated worker rows
  const groupedByWorker = new Map<string, AttendanceRecord[]>();
  for (const rec of sortedDaily) {
    const bucket = groupedByWorker.get(rec.employee_code) ?? [];
    bucket.push(rec);
    groupedByWorker.set(rec.employee_code, bucket);
  }

  const summaryRows: PeriodSummaryReportRow[] = Array.from(
    groupedByWorker.entries()
  ).map(([empCode, logs], idx) => {
    const first = logs[0];
    const workingDays = logs.length;
    const presentDays = logs.reduce((acc, log) => {
      if (log.status_code === 'P' || log.status_code === 'LATE') return acc + 1;
      if (log.status_code === 'HD') return acc + 0.5;
      return acc;
    }, 0);
    const lateDays = logs.filter((l) => l.status_code === 'LATE').length;
    const approvedLeaveDays = logs.filter((l) => l.status_code === 'L').length;
    const absentLopDays = logs.reduce((acc, l) => acc + l.lop_days, 0);
    const workedMinutes = logs.reduce(
      (acc, l) => acc + computeWorkedMinutes(l.in_time, l.out_time),
      0
    );
    const attendancePct =
      workingDays > 0
        ? Math.round((presentDays / workingDays) * 1000) / 10
        : 0;

    return {
      s_no: idx + 1,
      employee_code: empCode,
      division: first.division,
      name: first.name,
      category: first.category,
      working_days: workingDays,
      present_days: presentDays,
      late_days: lateDays,
      approved_leave_days: approvedLeaveDays,
      absent_lop_days: absentLopDays,
      total_hours_worked: formatTotalHours(workedMinutes),
      attendance_pct: attendancePct,
    };
  });

  // 6. Compute KPIs
  const totalWorkers = groupedByWorker.size;
  const totalPresentDaysOrPunches =
    query.period === 'daily'
      ? periodRecords.filter(
          (r) =>
            r.status_code === 'P' ||
            r.status_code === 'LATE' ||
            r.status_code === 'HD'
        ).length
      : summaryRows.reduce((acc, row) => acc + row.present_days, 0);
  const latePunchIns = periodRecords.filter(
    (r) => r.status_code === 'LATE'
  ).length;
  const absentLopCount =
    query.period === 'daily'
      ? periodRecords.filter((r) => r.status_code === 'LOP').length
      : summaryRows.reduce((acc, row) => acc + row.absent_lop_days, 0);
  const approvedLeaveCount = periodRecords.filter(
    (r) => r.status_code === 'L'
  ).length;

  // 7. Build Division-Wise Summary (Division 1 to 7) when All Divisions selected
  const divisionBreakdown: ReportDivisionBreakdown[] =
    query.divisionScope === 'ALL'
      ? ALL_DIVISIONS.map((div) => {
          const divLogs = periodRecords.filter((r) => r.division === div);
          const uniqueDivWorkers = new Set(divLogs.map((l) => l.employee_code))
            .size;
          const presentCount = divLogs.filter(
            (l) => l.status_code === 'P' || l.status_code === 'LATE'
          ).length;
          const halfDayCount = divLogs.filter((l) => l.status_code === 'HD').length;
          const lateCount = divLogs.filter(
            (l) => l.status_code === 'LATE'
          ).length;
          const divApprovedLeave = divLogs.filter(
            (l) => l.status_code === 'L'
          ).length;
          const divAbsentLop = divLogs.reduce((sum, l) => sum + l.lop_days, 0);
          const effectivePresent = presentCount + halfDayCount * 0.5;
          const attendanceRatePct =
            divLogs.length > 0
              ? Math.round((effectivePresent / divLogs.length) * 1000) / 10
              : 0;

          return {
            division: div,
            label: `Division ${div}`,
            totalWorkers: uniqueDivWorkers,
            presentCount: effectivePresent,
            lateCount,
            approvedLeaveCount: divApprovedLeave,
            absentLopCount: divAbsentLop,
            attendanceRatePct,
          };
        })
      : [];

  return {
    period: query.period,
    periodTitle,
    periodDisplay,
    divisionLabel,
    categoryLabel,
    fileBaseName,
    isAllDivisions: query.divisionScope === 'ALL',
    kpis: {
      totalWorkers,
      totalPresentDaysOrPunches,
      latePunchIns,
      absentLopCount,
      approvedLeaveCount,
      absentAndLeaveTotal: absentLopCount + approvedLeaveCount,
    },
    divisionBreakdown,
    dailyRows,
    summaryRows,
  };
}

export function exportAttendancePdfReport(
  report: GeneratedAttendanceReport,
  user: UserRoleRecord
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const generatedOn = formatGeneratedTimestamp();

  // Official Municipality Banner
  doc.setFillColor(30, 58, 95);
  doc.rect(14, 12, 269, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('RAJAPALAYAM MUNICIPALITY — BIOMETRIC ATTENDANCE REPORT', 148.5, 19.5, {
    align: 'center',
  });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(report.periodTitle.toUpperCase(), 148.5, 26, { align: 'center' });

  // Metadata Box
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Report Type: ${report.periodTitle}`, 14, 37);
  doc.text(`Period: ${report.periodDisplay}`, 110, 37);
  doc.text(`Category: ${report.categoryLabel}`, 215, 37);

  doc.text(`Division Scope: ${report.divisionLabel}`, 14, 43);
  doc.text(
    `Generated By: ${user.role_title} (${user.full_name})`,
    110,
    43
  );
  doc.text(`Generated On: ${generatedOn}`, 215, 43);

  // KPI Summary Box
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(147, 197, 253);
  doc.roundedRect(14, 47, 269, 12, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Total Workers: ${report.kpis.totalWorkers}`, 18, 54.5);
  doc.text(
    `Present Days / Punches: ${report.kpis.totalPresentDaysOrPunches}`,
    78,
    54.5
  );
  doc.text(`Late Punch-Ins: ${report.kpis.latePunchIns}`, 152, 54.5);
  doc.text(
    `Absent (LOP) & Leave: ${report.kpis.absentLopCount} LOP / ${report.kpis.approvedLeaveCount} Leave`,
    208,
    54.5
  );

  let nextY = 65;

  // Division-Wise Summary Table (All Divisions only)
  if (report.isAllDivisions && report.divisionBreakdown.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Division-Wise Attendance Summary (Divisions 1 to 7)', 14, nextY);
    autoTable(doc, {
      startY: nextY + 2,
      head: [
        [
          'Division',
          'Total Workers',
          'Present',
          'Late',
          'Approved Leave',
          'Absent (LOP)',
          'Attendance %',
        ],
      ],
      body: report.divisionBreakdown.map((d) => [
        d.label,
        String(d.totalWorkers),
        String(d.presentCount),
        String(d.lateCount),
        String(d.approvedLeaveCount),
        d.absentLopCount.toFixed(1),
        `${d.attendanceRatePct.toFixed(1)}%`,
      ]),
      styles: { fontSize: 8.5, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [239, 246, 255] },
      margin: { left: 14, right: 14 },
    });
    const tableState = doc as unknown as { lastAutoTable?: { finalY: number } };
    nextY = (tableState.lastAutoTable?.finalY ?? nextY + 35) + 8;
  }

  // Main Worker Attendance Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Worker Attendance Register', 14, nextY);

  if (report.period === 'daily') {
    autoTable(doc, {
      startY: nextY + 2,
      head: [
        [
          'S. No',
          'Employee Code',
          'Division',
          'Name',
          'Category',
          'In Time',
          'Out Time',
          'Total Duration',
          'Method',
          'Status',
        ],
      ],
      body: report.dailyRows.map((row) => [
        String(row.s_no),
        row.employee_code,
        `Division ${row.division}`,
        row.name,
        row.category,
        row.in_time,
        row.out_time,
        row.total_duration,
        formatMethodText(row.attendance_method),
        row.status_label,
      ]),
      styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 58, 95], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [239, 246, 255] },
      margin: { left: 14, right: 14 },
    });
  } else {
    autoTable(doc, {
      startY: nextY + 2,
      head: [
        [
          'S. No',
          'Employee Code',
          'Division',
          'Name',
          'Category',
          'Working Days',
          'Present Days',
          'Late Days',
          'Approved Leave',
          'Absent (LOP Days)',
          'Total Hours Worked',
          'Attendance %',
        ],
      ],
      body: report.summaryRows.map((row) => [
        String(row.s_no),
        row.employee_code,
        `Division ${row.division}`,
        row.name,
        row.category,
        String(row.working_days),
        String(row.present_days),
        String(row.late_days),
        String(row.approved_leave_days),
        row.absent_lop_days.toFixed(1),
        row.total_hours_worked,
        `${row.attendance_pct.toFixed(1)}%`,
      ]),
      styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 58, 95], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [239, 246, 255] },
      margin: { left: 14, right: 14 },
    });
  }

  // Official Signature Footer on final page
  const pageHeight = doc.internal.pageSize.getHeight();
  const tableState = doc as unknown as { lastAutoTable?: { finalY: number } };
  let sigY = (tableState.lastAutoTable?.finalY ?? 140) + 18;
  if (sigY > pageHeight - 16) {
    doc.addPage();
    sigY = 30;
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(18, sigY - 5, 78, sigY - 5);
  doc.line(115, sigY - 5, 182, sigY - 5);
  doc.line(220, sigY - 5, 278, sigY - 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Prepared by Div SO', 48, sigY, { align: 'center' });
  doc.text('Verified by Senior Officer / MHO', 148.5, sigY, {
    align: 'center',
  });
  doc.text('Approved by Commissioner', 249, sigY, { align: 'center' });

  doc.save(`${report.fileBaseName}.pdf`);
}

export function exportAttendanceExcelReport(
  report: GeneratedAttendanceReport,
  user: UserRoleRecord
): void {
  const wb = XLSX.utils.book_new();
  const generatedOn = formatGeneratedTimestamp();

  const headerRows: (string | number)[][] = [
    ['RAJAPALAYAM MUNICIPALITY — BIOMETRIC ATTENDANCE REPORT'],
    [report.periodTitle],
    [],
    ['Report Type', report.periodTitle, 'Period', report.periodDisplay],
    [
      'Division Scope',
      report.divisionLabel,
      'Work Category',
      report.categoryLabel,
    ],
    [
      'Generated By',
      `${user.role_title} (${user.full_name})`,
      'Generated On',
      generatedOn,
    ],
    [],
    [
      'Total Workers',
      report.kpis.totalWorkers,
      'Present Days / Punches',
      report.kpis.totalPresentDaysOrPunches,
      'Late Punch-Ins',
      report.kpis.latePunchIns,
      'Absent (LOP) & Leave',
      `${report.kpis.absentLopCount} LOP / ${report.kpis.approvedLeaveCount} Leave`,
    ],
    [],
  ];

  const tableHeader =
    report.period === 'daily'
      ? [
          'S. No',
          'Employee Code',
          'Division',
          'Name',
          'Category',
          'In Time',
          'Out Time',
          'Total Duration',
          'Method',
          'Status',
        ]
      : [
          'S. No',
          'Employee Code',
          'Division',
          'Name',
          'Category',
          'Working Days',
          'Present Days',
          'Late Days',
          'Approved Leave',
          'Absent (LOP Days)',
          'Total Hours Worked',
          'Attendance %',
        ];

  const tableDataRows =
    report.period === 'daily'
      ? report.dailyRows.map((r) => [
          r.s_no,
          r.employee_code,
          `Division ${r.division}`,
          r.name,
          r.category,
          r.in_time,
          r.out_time,
          r.total_duration,
          formatMethodText(r.attendance_method),
          r.status_label,
        ])
      : report.summaryRows.map((r) => [
          r.s_no,
          r.employee_code,
          `Division ${r.division}`,
          r.name,
          r.category,
          r.working_days,
          r.present_days,
          r.late_days,
          r.approved_leave_days,
          r.absent_lop_days,
          r.total_hours_worked,
          `${r.attendance_pct.toFixed(1)}%`,
        ]);

  const wsMain = XLSX.utils.aoa_to_sheet([
    ...headerRows,
    tableHeader,
    ...tableDataRows,
  ]);

  const mainSheetName =
    report.period === 'daily'
      ? 'Daily Report'
      : report.period === 'weekly'
      ? 'Weekly Report'
      : 'Monthly Report';

  XLSX.utils.book_append_sheet(wb, wsMain, mainSheetName);

  if (report.isAllDivisions && report.divisionBreakdown.length > 0) {
    const divSheetRows: (string | number)[][] = [
      ['RAJAPALAYAM MUNICIPALITY — DIVISION-WISE SUMMARY'],
      [`${report.periodTitle} • ${report.periodDisplay}`],
      [],
      [
        'Division',
        'Total Workers',
        'Present',
        'Late',
        'Approved Leave',
        'Absent (LOP)',
        'Attendance %',
      ],
      ...report.divisionBreakdown.map((d) => [
        d.label,
        d.totalWorkers,
        d.presentCount,
        d.lateCount,
        d.approvedLeaveCount,
        d.absentLopCount,
        `${d.attendanceRatePct.toFixed(1)}%`,
      ]),
    ];
    const wsDiv = XLSX.utils.aoa_to_sheet(divSheetRows);
    XLSX.utils.book_append_sheet(wb, wsDiv, 'Division Summary');
  }

  XLSX.writeFile(wb, `${report.fileBaseName}.xlsx`);
}
