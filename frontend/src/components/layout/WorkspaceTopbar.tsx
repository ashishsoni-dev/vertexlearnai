import type { RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, LogOut, Menu } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ThemeToggle } from '../shared/ThemeToggle';
import { useAuthStore } from '../../store/useAuthStore';
import { logout } from '../../services/api/authApi';
import { getMyNotifications, notificationQueryKeys } from '../../services/api/notificationsApi';
import { GlobalSearch } from './GlobalSearch';
import type { RoleName } from '../../types';

interface WorkspaceTopbarProps {
  role: RoleName;
  sidebarOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement>;
  onMenuClick: () => void;
}

export function WorkspaceTopbar({ role, sidebarOpen, menuButtonRef, onMenuClick }: WorkspaceTopbarProps) {
  const user = useAuthStore((state) => state.user);
  const unreadQuery = useQuery({
    queryKey: notificationQueryKeys.summary(user?.id ?? ''),
    queryFn: () => getMyNotifications({ status: 'all', page: 1, limit: 1 }),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
  const unreadCount = unreadQuery.data?.unread_count ?? 0;
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      // The client clears its in-memory session in either case. Do not claim the
      // server revoked the refresh session when the API did not confirm it.
      navigate('/login', {
        replace: true,
        state: { notice: 'Your local session was cleared, but server-side sign-out could not be confirmed.' },
      });
    }
  }

  const initials = user?.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'VL';

  return (
    <header className="workspace-topbar">
      <div className="topbar-left">
        <button
          ref={menuButtonRef}
          type="button"
          className="icon-button menu-button"
          onClick={onMenuClick}
          aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={sidebarOpen}
          aria-controls="workspace-sidebar"
        >
          <Menu size={20} />
        </button>
        <GlobalSearch role={role} />
      </div>
      <div className="topbar-actions">
        <ThemeToggle />
        <Link className="icon-button topbar-notification" to={`/${role}/notifications`} aria-label={`Open notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} title="Notifications">
          <Bell size={18} />
          {unreadCount > 0 ? <span className="topbar-notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
        </Link>
        <div className="topbar-account" aria-label={`Signed in as ${user?.full_name ?? 'account'}`}>
          <span className="avatar-placeholder" aria-hidden="true">{initials}</span>
          <span className="topbar-account-copy">
            <strong>{user?.full_name ?? 'Account'}</strong>
            <small>{role.charAt(0).toUpperCase() + role.slice(1)}</small>
          </span>
          <button type="button" className="topbar-signout" onClick={() => void handleLogout()}>
            <LogOut size={15} /> <span>Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
