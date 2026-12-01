import React, { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceDataset,
  AttendanceRecord,
  RegistrationPayload,
  UserRoleRecord,
  WorkerCategory,
  WorkerEnrollmentPayload,
  WorkerUpdatePayload,
} from './types/attendance';
import {
  buildApprovalsFromRecords,
  excelAttendanceService,
} from './services/excelAttendanceService';
import {
  canEditWorkCategory,
  getDailyWageByCategory,
  isMhoOrSeniorOfficerRole,
} from './utils/attendanceHelpers';
import { biometricApiService } from './services/biometricApiService';
import { AuthScreen } from './components/AuthScreen';
import { AttendanceReportsPage } from './components/AttendanceReportsPage';
import { Level1SupervisorView } from './components/Level1SupervisorView';
import { Level2TimekeeperView } from './components/Level2TimekeeperView';
import { Level3GmView } from './components/Level3GmView';

export const App: React.FC = () => {
  const [dataset, setDataset] = useState<AttendanceDataset>(() =>
    biometricApiService.getInitialDataset()
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserRoleRecord | null>(null);
  const [activePage, setActivePage] = useState<'dashboard' | 'reports'>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/reports'
      ? 'reports'
      : 'dashboard'
  );

  const navigateToPage = useCallback((page: 'dashboard' | 'reports') => {
    setActivePage(page);
    if (typeof window !== 'undefined') {
      const targetPath = page === 'reports' ? '/reports' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setActivePage(
        window.location.pathname === '/reports' ? 'reports' : 'dashboard'
      );
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const loadFromDatabaseApi = useCallback(async (isManualSync = false) => {
    try {
      if (isManualSync) {
        setIsRefreshing(true);
      }
      setLoadError(null);
      const loaded = await biometricApiService.fetchAttendanceWithFallback();
      if (loaded.dataSourceMode !== 'api' && loaded.dataSourceMessage) {
        setLoadError(loaded.dataSourceMessage);
      }
      setDataset((prev) => ({
        ...loaded,
        users: prev.users.length > 0 ? prev.users : loaded.users,
      }));
    } catch {
      const offlineMsg = 'Showing cached/offline data (Live API timed out)';
      setLoadError(offlineMsg);
      setDataset((prev) => ({
        ...prev,
        dataSourceMode: 'excel',
        dataSourceMessage: offlineMsg,
      }));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadFromDatabaseApi(false);
  }, [loadFromDatabaseApi]);

  const handleRegister = (payload: RegistrationPayload): UserRoleRecord => {
    const existing = dataset?.users ?? [];
    const created = excelAttendanceService.createRegisteredUser(existing, payload);
    setDataset((prev) =>
      prev
        ? {
            ...prev,
            users: [...prev.users, created],
          }
        : prev
    );
    return created;
  };

  const handleEnrollWorker = (
    payload: WorkerEnrollmentPayload
  ): AttendanceRecord => {
    const existing = dataset?.records ?? [];
    const created = excelAttendanceService.createAttendanceRecord(
      existing,
      payload,
      currentUser?.full_name ?? 'K. Meenakshi'
    );
    setDataset((prev) => {
      if (!prev) return prev;
      const updatedRecords = [...prev.records, created];
      const approvalStatusMap = new Map(
        prev.monthlyApprovals.map((a) => [
          a.employee_code,
          {
            gm_approval_status: a.gm_approval_status,
            approved_by: a.approved_by,
          },
        ])
      );
      const updatedApprovals = buildApprovalsFromRecords(
        updatedRecords,
        approvalStatusMap
      );
      const availableDates = Array.from(
        new Set(updatedRecords.map((r) => r.date))
      ).sort((a, b) => b.localeCompare(a));

      return {
        ...prev,
        records: updatedRecords,
        monthlyApprovals: updatedApprovals,
        availableDates,
      };
    });
    return created;
  };

  const handleUpdateEmployee = (payload: WorkerUpdatePayload) => {
    setDataset((prev) => {
      if (!prev) return prev;
      const updatedRecords = excelAttendanceService.updateEmployeeProfile(
        prev.records,
        payload,
        currentUser?.full_name ?? 'K. Meenakshi'
      );
      const approvalStatusMap = new Map(
        prev.monthlyApprovals.map((a) => [
          a.employee_code,
          {
            gm_approval_status: a.gm_approval_status,
            approved_by: a.approved_by,
          },
        ])
      );
      const updatedApprovals = buildApprovalsFromRecords(
        updatedRecords,
        approvalStatusMap
      );
      return {
        ...prev,
        records: updatedRecords,
        monthlyApprovals: updatedApprovals,
        syncedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
    });
  };

  const handleUpdateWorkerCategory = (
    employeeCode: string,
    newCategory: WorkerCategory
  ) => {
    if (!canEditWorkCategory(currentUser)) return;
    const editorName = currentUser?.full_name ?? 'Senior Officer';

    setDataset((prev) => {
      if (!prev) return prev;
      const dailyWage = getDailyWageByCategory(newCategory);
      const updatedRecords = prev.records.map((rec) =>
        rec.employee_code === employeeCode
          ? {
              ...rec,
              category: newCategory,
              raw_designation: newCategory,
              daily_wage_inr: dailyWage,
              daily_lop_deduction_inr: Math.round(rec.lop_days * dailyWage),
              verified_by: editorName,
            }
          : rec
      );

      const approvalStatusMap = new Map(
        prev.monthlyApprovals.map((a) => [
          a.employee_code,
          {
            gm_approval_status: a.gm_approval_status,
            approved_by: a.approved_by,
          },
        ])
      );

      const updatedApprovals = buildApprovalsFromRecords(
        updatedRecords,
        approvalStatusMap
      );

      return {
        ...prev,
        records: updatedRecords,
        monthlyApprovals: updatedApprovals,
        syncedAt: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
    });

    void biometricApiService.updateWorkerCategory(employeeCode, newCategory);
  };

  const handleApproveMonthlyLop = (approvalIds: string[]) => {
    if (!currentUser) return;
    const idSet = new Set(approvalIds);
    setDataset((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        monthlyApprovals: prev.monthlyApprovals.map((row) =>
          idSet.has(row.approval_id)
            ? {
                ...row,
                gm_approval_status: 'Approved',
                approved_by: `${currentUser.full_name} (Commissioner)`,
              }
            : row
        ),
      };
    });
  };

  if (!currentUser) {
    return (
      <AuthScreen
        users={dataset.users}
        onSignIn={(user) => {
          navigateToPage('dashboard');
          setCurrentUser(user);
        }}
        isLoading={false}
        loadError={loadError}
      />
    );
  }

  const handleSignOut = () => {
    navigateToPage('dashboard');
    setCurrentUser(null);
  };

  if (activePage === 'reports') {
    return (
      <AttendanceReportsPage
        user={currentUser}
        dataset={dataset}
        isRefreshing={isRefreshing}
        onRefresh={() => void loadFromDatabaseApi(true)}
        onBackToDashboard={() => navigateToPage('dashboard')}
        onSignOut={handleSignOut}
      />
    );
  }

  if (currentUser.access_level === 1) {
    return (
      <Level1SupervisorView
        user={currentUser}
        dataset={dataset}
        isRefreshing={isRefreshing}
        onRefresh={() => void loadFromDatabaseApi(true)}
        onOpenReports={() => navigateToPage('reports')}
        onSignOut={handleSignOut}
      />
    );
  }

  if (isMhoOrSeniorOfficerRole(currentUser)) {
    return (
      <Level2TimekeeperView
        user={currentUser}
        dataset={dataset}
        isRefreshing={isRefreshing}
        onRefresh={() => void loadFromDatabaseApi(true)}
        onEnrollWorker={handleEnrollWorker}
        onUpdateEmployee={handleUpdateEmployee}
        onUpdateWorkerCategory={handleUpdateWorkerCategory}
        onRegisterUser={handleRegister}
        onOpenReports={() => navigateToPage('reports')}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <Level3GmView
      user={currentUser}
      dataset={dataset}
      isRefreshing={isRefreshing}
      onRefresh={() => void loadFromDatabaseApi(true)}
      onApproveMonthlyLop={handleApproveMonthlyLop}
      onOpenReports={() => navigateToPage('reports')}
      onSignOut={handleSignOut}
    />
  );
};

export default App;
