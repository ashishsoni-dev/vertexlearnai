import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { WorkspaceSidebar } from '../components/layout/WorkspaceSidebar';
import { WorkspaceTopbar } from '../components/layout/WorkspaceTopbar';
import type { RoleName } from '../types';

interface WorkspaceLayoutProps {
  role: RoleName;
}

export function WorkspaceLayout({ role }: WorkspaceLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpen = useRef(false);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // Return keyboard focus to the menu button after the mobile drawer closes.
  useEffect(() => {
    if (wasSidebarOpen.current && !sidebarOpen) {
      menuButtonRef.current?.focus();
    }

    wasSidebarOpen.current = sidebarOpen;
  }, [sidebarOpen]);

  return (
    <div className="workspace-layout" data-workspace-role={role}>
      <WorkspaceSidebar role={role} open={sidebarOpen} onClose={closeSidebar} />
      <div className="workspace-main-column">
        <WorkspaceTopbar
          role={role}
          sidebarOpen={sidebarOpen}
          menuButtonRef={menuButtonRef}
          onMenuClick={openSidebar}
        />
        <main className="workspace-content"><Outlet /></main>
      </div>
    </div>
  );
}
