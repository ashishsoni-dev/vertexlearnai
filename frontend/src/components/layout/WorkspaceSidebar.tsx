import { useEffect, useRef } from 'react';
import {
  Bell,
  BookOpen,
  ChartNoAxesCombined,
  ClipboardList,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  MessageSquareWarning,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { demoNav } from '../../fixtures/demoData';
import { BrandMark } from '../shared/BrandMark';
import type { RoleName } from '../../types';

const iconMap = {
  LayoutDashboard,
  BookOpen,
  Sparkles,
  ClipboardList,
  GraduationCap,
  Bell,
  FolderKanban,
  Users,
  ShieldCheck,
  MessageSquareWarning,
  ChartNoAxesCombined,
};

interface WorkspaceSidebarProps {
  role: RoleName;
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function WorkspaceSidebar({ role, open, onClose }: WorkspaceSidebarProps) {
  const navItems = demoNav[role];
  const location = useLocation();
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isInstructorCourseBuilderRoute = role === 'instructor' && location.pathname.startsWith('/instructor/courses/') && location.pathname !== '/instructor/courses';
  const roleTitle = role.charAt(0).toUpperCase() + role.slice(1);

  // The desktop sidebar stays available. On mobile, an off-canvas closed drawer
  // must not be reachable by keyboard or exposed as active navigation.
  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateInertState = () => {
      sidebar.inert = mediaQuery.matches && !open;

      // If the viewport becomes desktop-sized while the drawer is open, close
      // the modal drawer and restore the normal desktop sidebar behaviour.
      if (!mediaQuery.matches && open) onClose();
    };

    updateInertState();
    mediaQuery.addEventListener('change', updateInertState);

    return () => mediaQuery.removeEventListener('change', updateInertState);
  }, [open, onClose]);

  // Make the mobile navigation drawer keyboard-operable and keep focus inside
  // it until it closes. Escape closes it; the layout restores focus to its trigger.
  useEffect(() => {
    if (!open) return;

    const sidebarElement = sidebarRef.current;
    if (!sidebarElement) return;
    const drawer: HTMLElement = sidebarElement;

    // Start at the first element in DOM/tab order so Shift+Tab and Tab wrap
    // consistently at the same boundaries used by the focus-trap handler.
    const firstFocusTarget = drawer.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    firstFocusTarget?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusableElements = Array.from(
        drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => element.getClientRects().length > 0);

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];

      if (!first || !last) {
        event.preventDefault();
        drawer.focus();
        return;
      }

      const activeElement = document.activeElement;
      if (event.shiftKey && (activeElement === first || !drawer.contains(activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || !drawer.contains(activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      {open ? <button className="sidebar-scrim" aria-label="Close navigation" tabIndex={-1} onClick={onClose} /> : null}
      <aside
        ref={sidebarRef}
        id="workspace-sidebar"
        className={`workspace-sidebar${open ? ' sidebar-open' : ''}`}
        aria-label={`${roleTitle} workspace navigation`}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        tabIndex={-1}
      >
        <div className="sidebar-brand-row">
          <NavLink to="/" className="brand-link" onClick={onClose}>
            <BrandMark />
          </NavLink>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-button sidebar-close"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={19} />
          </button>
        </div>
        <div className="workspace-label">{roleTitle} workspace</div>
        <nav className="sidebar-nav" aria-label={`${roleTitle} workspace sections`}>
          {navItems.map((item) => {
            const Icon = iconMap[item.icon as keyof typeof iconMap];
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) => `sidebar-link${(isActive || (item.to === '/instructor/courses/new' && isInstructorCourseBuilderRoute)) ? ' active' : ''}`}
                end
              >
                <Icon size={18} strokeWidth={1.9} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help-icon"><Sparkles size={17} /></div>
          <div>
            <strong>Learning, made clearer</strong>
            <p>Course-focused guidance, one step at a time.</p>
          </div>
        </div>
      </aside>
    </>
  );
}
