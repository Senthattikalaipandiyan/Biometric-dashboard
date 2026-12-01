import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  Lock,
  ScanFace,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AttendanceDataset,
  DivisionNumber,
  UserRoleRecord,
} from '../types/attendance';
import { ALL_DIVISIONS, formatDisplayDate } from '../utils/attendanceHelpers';
import {
  buildAttendanceReportData,
  exportAttendanceExcelReport,
  exportAttendancePdfReport,
  getAvailableMonths,
  getDefaultWeekRange,
  type ReportDivisionScope,
  type ReportPeriodType,
} from '../services/reportService';
import { StatusBadge } from './StatusBadge';

interface AttendanceReportsPanelProps {
  user: UserRoleRecord;
  dataset: AttendanceDataset;
  searchQuery: string;
}

export const AttendanceReportsPanel: React.FC<AttendanceReportsPanelProps> = ({
  user,
  dataset,
  searchQuery,
}) => {
  const isDivisionLocked =
    user.access_level === 1 && typeof user.assigned_division === 'number';
  const lockedDivision: DivisionNumber =
    typeof user.assigned_division === 'number'
      ? (user.assigned_division as DivisionNumber)
      : 1;

  const defaultAnchorDate = dataset.latestDate || '2026-11-30';
  const defaultWeek = useMemo(
    () => getDefaultWeekRange(defaultAnchorDate),
    [defaultAnchorDate]
  );
  const availableMonths = useMemo(
    () => getAvailableMonths(dataset.records, defaultAnchorDate),
    [dataset.records, defaultAnchorDate]
  );

  const [period, setPeriod] = useState<ReportPeriodType>('daily');
  const [dailyDate, setDailyDate] = useState<string>(defaultAnchorDate);
  const [weekStart, setWeekStart] = useState<string>(defaultWeek.startDate);
  const [weekEnd, setWeekEnd] = useState<string>(defaultWeek.endDate);
  const [monthValue, setMonthValue] = useState<string>(
    availableMonths[0]?.value ?? defaultAnchorDate.slice(0, 7)
  );
  const [selectedDivisionScope, setSelectedDivisionScope] =
    useState<ReportDivisionScope>(isDivisionLocked ? lockedDivision : 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const effectiveDivisionScope: ReportDivisionScope = isDivisionLocked
    ? lockedDivision
    : selectedDivisionScope;

  const report = useMemo(
    () =>
      buildAttendanceReportData(dataset, {
        period,
        dailyDate,
        weekStart,
        weekEnd,
        monthValue,
        divisionScope: effectiveDivisionScope,
        categoryFilter,
        searchQuery,
      }),
    [
      dataset,
      period,
      dailyDate,
      weekStart,
      weekEnd,
      monthValue,
      effectiveDivisionScope,
      categoryFilter,
      searchQuery,
    ]
  );

  return (
    <div className="space-y-5">
      {/* Reports Header & Dual Export Actions */}
      <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-lg font-bold text-[#0F172A]">
              Attendance Reports — Rajapalayam Municipality
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200">
              {isDivisionLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>Division {lockedDivision} Only</span>
                </>
              ) : (
                <>
                  <Building2 className="h-3.5 w-3.5" />
                  <span>All Divisions Access (1–7)</span>
                </>
              )}
            </span>
          </div>
          <p className="text-[15px] font-medium text-slate-700 mt-1">
            {report.periodTitle} •{' '}
            <strong className="text-[#0F172A]">{report.periodDisplay}</strong> •{' '}
            <span className="text-[#1D4ED8] font-semibold">
              {report.divisionLabel}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportAttendancePdfReport(report, user)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[15px] font-semibold shadow-sm transition-colors"
          >
            <FileText className="h-4 w-4" />
            <span>Download PDF Report</span>
          </button>
          <button
            type="button"
            onClick={() => exportAttendanceExcelReport(report, user)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-blue-300 bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] text-[15px] font-semibold shadow-xs transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Download Excel Report (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Period Tabs & Senior-Friendly Filter Controls */}
      <div className="bg-white rounded-xl border border-blue-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 pb-3.5">
          <div className="inline-flex flex-wrap rounded-lg bg-[#EFF6FF] p-1 border border-blue-200 gap-1">
            {(
              [
                { id: 'daily', label: 'Daily Report' },
                { id: 'weekly', label: 'Weekly Report' },
                { id: 'monthly', label: 'Monthly Report' },
              ] as const
            ).map((tab) => {
              const active = period === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriod(tab.id)}
                  className={`px-4 py-2 rounded-md text-[15px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-[#0F172A] hover:bg-blue-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <Calendar className="h-4 w-4 text-[#1D4ED8]" />
            <span>Period: {report.periodDisplay}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Period-Specific Date / Range Selector */}
          {period === 'daily' && (
            <div>
              <label className="block text-sm font-semibold text-[#0F172A] mb-1">
                Report Date ({formatDisplayDate(dailyDate)})
              </label>
              <input
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          )}

          {period === 'weekly' && (
            <>
              <div>
                <label className="block text-sm font-semibold text-[#0F172A] mb-1">
                  Week Start ({formatDisplayDate(weekStart)})
                </label>
                <input
                  type="date"
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0F172A] mb-1">
                  Week End ({formatDisplayDate(weekEnd)})
                </label>
                <input
                  type="date"
                  value={weekEnd}
                  onChange={(e) => setWeekEnd(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
            </>
          )}

          {period === 'monthly' && (
            <div>
              <label className="block text-sm font-semibold text-[#0F172A] mb-1">
                Month &amp; Year
              </label>
              <select
                value={monthValue}
                onChange={(e) => setMonthValue(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                {availableMonths.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Division Selector (Locked for Div SO, Open for Senior Officer / MHO / Commissioner) */}
          <div>
            <label className="block text-sm font-semibold text-[#0F172A] mb-1">
              Division Scope
            </label>
            {isDivisionLocked ? (
              <div className="w-full px-3.5 py-2 rounded-lg border border-blue-200 bg-[#EFF6FF] text-[15px] font-semibold text-[#1D4ED8] flex items-center justify-between">
                <span>Division {lockedDivision} (Assigned)</span>
                <Lock className="h-4 w-4 shrink-0" />
              </div>
            ) : (
              <select
                value={String(effectiveDivisionScope)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDivisionScope(
                    val === 'ALL' ? 'ALL' : (Number(val) as DivisionNumber)
                  );
                }}
                className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                <option value="ALL">All Divisions (1–7)</option>
                {ALL_DIVISIONS.map((div) => (
                  <option key={div} value={String(div)}>
                    Division {div}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Work Category Filter */}
          <div>
            <label className="block text-sm font-semibold text-[#0F172A] mb-1">
              Work Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-blue-300 bg-white text-[15px] font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            >
              <option value="ALL">All Categories</option>
              <option value="Sanitary Worker">Sanitary Worker</option>
              <option value="Driver">Driver</option>
              <option value="Supervisor">Supervisor</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">
              Total Workers
            </span>
            <div className="h-9 w-9 rounded-lg bg-[#EFF6FF] flex items-center justify-center text-[#1D4ED8]">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <p className="text-3xl font-bold text-[#0F172A] mt-2">
            {report.kpis.totalWorkers}
          </p>
          <p className="text-sm font-medium text-slate-700 mt-1">
            {report.divisionLabel}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">
              Total Present Days / Punches
            </span>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <p className="text-3xl font-bold text-emerald-700 mt-2">
            {report.kpis.totalPresentDaysOrPunches}
          </p>
          <p className="text-sm font-medium text-emerald-800 mt-1">
            Verified biometric punches
          </p>
        </div>

        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">
              Late Punch-Ins
            </span>
            <div className="h-9 w-9 rounded-lg bg-amber-50 flex items-center justify-center text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <p className="text-3xl font-bold text-amber-800 mt-2">
            {report.kpis.latePunchIns}
          </p>
          <p className="text-sm font-medium text-amber-900 mt-1">
            Late arrival records in period
          </p>
        </div>

        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#0F172A]">
              Absent (Loss of Pay) &amp; Approved Leave
            </span>
            <div className="h-9 w-9 rounded-lg bg-red-50 flex items-center justify-center text-red-700">
              <XCircle className="h-5 w-5" />
            </div>
          </div>
          <p className="text-3xl font-bold text-red-700 mt-2">
            {report.kpis.absentAndLeaveTotal}
          </p>
          <p className="text-sm font-medium text-slate-700 mt-1">
            {report.kpis.absentLopCount} LOP • {report.kpis.approvedLeaveCount}{' '}
            Approved Leave
          </p>
        </div>
      </div>

      {/* Division-Wise Summary Table when All Divisions selected */}
      {report.isAllDivisions && (
        <div className="bg-white rounded-xl border border-blue-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-200 bg-[#EFF6FF]/70 flex items-center justify-between">
            <div>
              <h4 className="text-base font-bold text-[#0F172A]">
                Division-Wise Summary Table (Division 1 to Division 7)
              </h4>
              <p className="text-sm font-medium text-slate-700 mt-0.5">
                Consolidated metrics for {report.periodDisplay}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#DBEAFE]/70 text-[#0F172A] text-[13px] uppercase tracking-wide border-b border-blue-200">
                  <th className="py-3.5 px-4 font-bold">Division</th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Total Workers
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">Present</th>
                  <th className="py-3.5 px-4 font-bold text-right">Late</th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Approved Leave
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Absent (LOP)
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Attendance %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100 text-[15px] font-medium text-[#0F172A]">
                {report.divisionBreakdown.map((divRow) => (
                  <tr
                    key={divRow.division}
                    className="hover:bg-[#EFF6FF]/70 transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-[#1D4ED8]">
                      {divRow.label}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">
                      {divRow.totalWorkers}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-700">
                      {divRow.presentCount}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-amber-800">
                      {divRow.lateCount}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#1D4ED8]">
                      {divRow.approvedLeaveCount}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-red-700">
                      {divRow.absentLopCount.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#0F172A]">
                      {divRow.attendanceRatePct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Worker Report Table (Daily vs Weekly/Monthly) */}
      <div className="bg-white rounded-xl border border-blue-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-200 bg-[#EFF6FF]/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-[#0F172A]">
              {report.periodTitle} Register
            </h4>
            <p className="text-sm font-medium text-slate-700 mt-0.5">
              Showing{' '}
              {report.period === 'daily'
                ? report.dailyRows.length
                : report.summaryRows.length}{' '}
              worker rows • {report.divisionLabel} • {report.categoryLabel}
            </p>
          </div>

          <button
            type="button"
            onClick={() => exportAttendancePdfReport(report, user)}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1D4ED8] hover:underline"
          >
            <Download className="h-4 w-4" />
            <span>{report.fileBaseName}.pdf</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          {report.period === 'daily' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#DBEAFE]/70 text-[#0F172A] text-[13px] uppercase tracking-wide border-b border-blue-200">
                  <th className="py-3.5 px-4 font-bold">S. No</th>
                  <th className="py-3.5 px-4 font-bold">Employee Code</th>
                  <th className="py-3.5 px-4 font-bold">Division</th>
                  <th className="py-3.5 px-4 font-bold">Name</th>
                  <th className="py-3.5 px-4 font-bold">Category</th>
                  <th className="py-3.5 px-4 font-bold">In Time</th>
                  <th className="py-3.5 px-4 font-bold">Out Time</th>
                  <th className="py-3.5 px-4 font-bold">Total Duration</th>
                  <th className="py-3.5 px-4 font-bold">Method</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100 text-[15px] font-medium text-[#0F172A]">
                {report.dailyRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-10 text-center text-[15px] text-slate-700"
                    >
                      No attendance records found for {report.periodDisplay}.
                    </td>
                  </tr>
                ) : (
                  report.dailyRows.map((row) => (
                    <tr
                      key={`${row.employee_code}-${row.s_no}`}
                      className="hover:bg-[#EFF6FF]/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-semibold">{row.s_no}</td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#1D4ED8]">
                        {row.employee_code}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-semibold">
                        Division {row.division}
                      </td>
                      <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                        {row.name}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.in_time}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.out_time}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-semibold">
                        {row.total_duration}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {row.attendance_method === 'Face' ? (
                            <ScanFace className="h-4 w-4 text-[#2563EB]" />
                          ) : row.attendance_method === 'Finger' ? (
                            <Fingerprint className="h-4 w-4 text-[#1D4ED8]" />
                          ) : null}
                          {row.attendance_method === 'Face'
                            ? 'Face Scan'
                            : row.attendance_method === 'Finger'
                            ? 'Fingerprint'
                            : '--'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge statusCode={row.status_code} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#DBEAFE]/70 text-[#0F172A] text-[13px] uppercase tracking-wide border-b border-blue-200">
                  <th className="py-3.5 px-4 font-bold">S. No</th>
                  <th className="py-3.5 px-4 font-bold">Employee Code</th>
                  <th className="py-3.5 px-4 font-bold">Division</th>
                  <th className="py-3.5 px-4 font-bold">Name</th>
                  <th className="py-3.5 px-4 font-bold">Category</th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Working Days
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Present Days
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Late Days
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Approved Leave
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Absent (LOP Days)
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Total Hours Worked
                  </th>
                  <th className="py-3.5 px-4 font-bold text-right">
                    Attendance %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100 text-[15px] font-medium text-[#0F172A]">
                {report.summaryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={12}
                      className="py-10 text-center text-[15px] text-slate-700"
                    >
                      No attendance records found for {report.periodDisplay}.
                    </td>
                  </tr>
                ) : (
                  report.summaryRows.map((row) => (
                    <tr
                      key={row.employee_code}
                      className="hover:bg-[#EFF6FF]/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-semibold">{row.s_no}</td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#1D4ED8]">
                        {row.employee_code}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-semibold">
                        Division {row.division}
                      </td>
                      <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                        {row.name}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold">
                        {row.working_days}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-emerald-700">
                        {row.present_days}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-amber-800">
                        {row.late_days}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#1D4ED8]">
                        {row.approved_leave_days}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-red-700">
                        {row.absent_lop_days.toFixed(1)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold whitespace-nowrap">
                        {row.total_hours_worked}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold">
                        {row.attendance_pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
