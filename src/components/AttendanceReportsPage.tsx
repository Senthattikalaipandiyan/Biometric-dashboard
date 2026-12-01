import React, { useState } from 'react';
import { ArrowLeft, FileBarChart2, RefreshCw } from 'lucide-react';
import type { AttendanceDataset, UserRoleRecord } from '../types/attendance';
import { AppShell, type SidebarNavItem } from './AppShell';
import { AttendanceReportsPanel } from './AttendanceReportsPanel';

interface AttendanceReportsPageProps {
  user: UserRoleRecord;
  dataset: AttendanceDataset;
  isRefreshing: boolean;
  onRefresh: () => void;
  onBackToDashboard: () => void;
  onSignOut: () => void;
}

export const AttendanceReportsPage: React.FC<AttendanceReportsPageProps> = ({
  user,
  dataset,
  isRefreshing,
  onRefresh,
  onBackToDashboard,
  onSignOut,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const navItems: SidebarNavItem[] = [
    {
      id: 'dashboard',
      label: 'Back to Dashboard',
      icon: <ArrowLeft className="h-4 w-4" />,
    },
    {
      id: 'reports',
      label: 'Attendance Reports',
      icon: <FileBarChart2 className="h-4 w-4" />,
    },
  ];

  const profileSubtitle =
    user.access_level === 1 && typeof user.assigned_division === 'number'
      ? `Div ${user.assigned_division} SO • Division ${user.assigned_division}`
      : user.role_title;

  return (
    <AppShell
      pageTitle={`Attendance Reports — ${user.role_title}`}
      user={user}
      profileSubtitle={profileSubtitle}
      navItems={navItems}
      activeNavId="reports"
      onSelectNav={(id) => {
        if (id === 'dashboard') {
          onBackToDashboard();
        }
      }}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Filter report by code or name..."
      dateLabel={dataset.latestDate}
      sourceFile={dataset.sourceFile}
      syncedAt={dataset.syncedAt}
      dataSourceMode={dataset.dataSourceMode}
      dataSourceMessage={dataset.dataSourceMessage}
      notificationCount={0}
      onSignOut={onSignOut}
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-300 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[15px] font-semibold transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Dashboard</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[15px] font-semibold shadow-sm transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Refresh Device Data</span>
          </button>
        </div>
      }
    >
      <AttendanceReportsPanel
        user={user}
        dataset={dataset}
        searchQuery={searchQuery}
      />
    </AppShell>
  );
};
