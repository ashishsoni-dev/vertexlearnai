import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, CircleAlert, Clock3,
  MessageSquareWarning, RefreshCw, Search, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { getApiErrorMessage } from '../../services/api/client';
import { courseQueryKeys } from '../../services/api/coursesApi';
import { studentDiscussionQueryKeys } from '../../services/api/studentDiscussionsApi';
import {
  adminQueryKeys,
  getAdminModerationReports,
  getAdminPendingCourses,
  getAdminUsers,
  reviewAdminCourse,
  reviewAdminModerationReport,
  setAdminUserSuspended,
  updateAdminUserRole,
  type AdminModerationReport,
  type AdminModerationReportParams,
  type AdminModerationStatus,
  type AdminPendingCourse,
  type AdminRole,
  type AdminUserListParams,
  type AdminUserRecord,
} from '../../services/api/adminApi';
import {
  ADMIN_ROLE_OPTIONS,
  canManageAdminUser,
  canRevokeAdminRole,
  formatAdminCoursePrice,
  formatAdminDate,
  formatAdminModerationStatus,
  formatAdminRole,
  formatAdminUserStatus,
  getAdminRoleAction,
  getAdminUserInitials,
  getManagedCourseCount,
} from './adminWorkspaceModel';

export type AdminSection = 'dashboard' | 'users' | 'approvals' | 'moderation' | 'analytics';

interface AdminWorkspacePageProps {
  section: AdminSection;
}

const PAGE_SIZE = 20;

type StatusTone = 'neutral' | 'success' | 'warning' | 'danger';

const sectionInfo: Record<AdminSection, { title: string; eyebrow: string; description: string }> = {
  dashboard: { title: 'Admin Dashboard', eyebrow: 'PLATFORM OVERVIEW', description: 'Review live account, course approval and moderation records for your tenant.' },
  users: { title: 'User Management', eyebrow: 'PEOPLE & ACCESS', description: 'Search accounts, manage assigned roles and suspend or reactivate access.' },
  approvals: { title: 'Course Approvals', eyebrow: 'COURSE GOVERNANCE', description: 'Review instructor-submitted courses awaiting an approval decision.' },
  moderation: { title: 'Forum Moderation', eyebrow: 'COMMUNITY SAFETY', description: 'Review real course discussion reports and record moderation outcomes.' },
  analytics: { title: 'Platform Analytics', eyebrow: 'METRICS UNAVAILABLE', description: 'Analytics remain unavailable while the required metric definitions are unresolved.' },
};

function StatusPill({ children, tone = 'neutral' }: { children: string; tone?: StatusTone }) {
  return <span className={`admin-status admin-status-${tone}`}>{children}</span>;
}

function MetricCard({ label, value, note, icon: Icon, tone }: { label: string; value: string | number; note: string; icon: typeof Users; tone: string }) {
  return (
    <article className="admin-metric-card">
      <span className={`admin-metric-icon ${tone}`}><Icon size={20} /></span>
      <div className="admin-metric-copy">
        <strong>{value}</strong>
        <span>{label}</span>
        <small>{note}</small>
      </div>
    </article>
  );
}

function PanelHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <div className="admin-panel-heading">
      <div>{eyebrow ? <span className="admin-eyebrow">{eyebrow}</span> : null}<h2>{title}</h2></div>
      {action}
    </div>
  );
}

function AdminHero({ section }: { section: AdminSection }) {
  const info = sectionInfo[section];
  return (
    <header className="admin-hero">
      <div className="admin-hero-copy">
        <span className="admin-eyebrow"><Sparkles size={12} /> {info.eyebrow}</span>
        <h1>{info.title}</h1>
        <p>{info.description}</p>
        <div className="admin-hero-meta"><span><ShieldCheck size={13} /> Authenticated Admin workspace</span><span><span className="admin-live-dot" /> Live API records</span></div>
      </div>
      <div className="admin-hero-art" aria-hidden="true"><ShieldCheck size={74} strokeWidth={1.2} /><span className="admin-orbit orbit-one" /><span className="admin-orbit orbit-two" /><Sparkles className="admin-art-spark" size={20} /></div>
    </header>
  );
}

const ADMIN_MODAL_FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function AdminModal({ title, description, onClose, children }: { title: string; description?: string; onClose: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (dialogElement === null) return;
    // Capture the non-null element in a stable local for the keyboard handler.
    const activeDialog: HTMLElement = dialogElement;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const focusableElements = () => Array.from(
      activeDialog.querySelectorAll<HTMLElement>(ADMIN_MODAL_FOCUSABLE_SELECTOR),
    ).filter((element) => element.getClientRects().length > 0);

    const first = focusableElements()[0];
    (first ?? activeDialog).focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const elements = focusableElements();
      const firstFocusable = elements[0];
      const lastFocusable = elements[elements.length - 1];
      if (!firstFocusable || !lastFocusable) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }

      const activeElement = document.activeElement;
      if (event.shiftKey && (activeElement === firstFocusable || !activeDialog.contains(activeElement))) {
        event.preventDefault();
        lastFocusable.focus();
      } else if (!event.shiftKey && (activeElement === lastFocusable || !activeDialog.contains(activeElement))) {
        event.preventDefault();
        firstFocusable.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        ref={dialogRef}
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-modal-title"
        aria-describedby={description ? 'admin-modal-description' : undefined}
        tabIndex={-1}
      >
        <div className="admin-modal-heading"><div><h2 id="admin-modal-title">{title}</h2>{description ? <p id="admin-modal-description">{description}</p> : null}</div><button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
        {children}
      </section>
    </div>
  );
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="admin-api-state is-error" role="alert">
      <CircleAlert size={22} />
      <strong>We could not load this information.</strong>
      <span>{message}</span>
      <button className="admin-button admin-button-secondary admin-button-small" type="button" onClick={retry}><RefreshCw size={14} /> Try again</button>
    </div>
  );
}

function EmptyState({ title, message, icon: Icon = CheckCircle2 }: { title: string; message: string; icon?: typeof Users }) {
  return <div className="admin-empty-state"><Icon size={28} /><strong>{title}</strong><span>{message}</span></div>;
}

function pageCount(totalPages: number | undefined): number {
  return Math.max(1, totalPages ?? 1);
}

function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="admin-pagination" aria-label="Pagination">
      <button className="admin-button admin-button-secondary admin-button-small" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}><ArrowLeft size={14} /> Previous</button>
      <span>Page {page} of {totalPages}</span>
      <button className="admin-button admin-button-secondary admin-button-small" type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next <ArrowRight size={14} /></button>
    </nav>
  );
}

export function AdminWorkspacePage({ section }: AdminWorkspacePageProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = currentUser?.id ?? '';

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AdminRole>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [userPage, setUserPage] = useState(1);
  const [coursePage, setCoursePage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [pendingSuspension, setPendingSuspension] = useState<{ user: AdminUserRecord; suspended: boolean } | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<AdminPendingCourse | null>(null);
  const [courseReviewComment, setCourseReviewComment] = useState('');
  const [reportFilter, setReportFilter] = useState<AdminModerationStatus | 'all'>('pending');
  const [reportPage, setReportPage] = useState(1);
  const [selectedReport, setSelectedReport] = useState<AdminModerationReport | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  const userParams: AdminUserListParams = {
    page: userPage,
    limit: PAGE_SIZE,
    ...(userSearch.trim() ? { q: userSearch.trim() } : {}),
    ...(roleFilter !== 'all' ? { role: roleFilter } : {}),
    ...(userStatusFilter !== 'all' ? { status: userStatusFilter } : {}),
  };
  const reportParams: AdminModerationReportParams = {
    page: reportPage,
    limit: PAGE_SIZE,
    ...(reportFilter !== 'all' ? { status: reportFilter } : {}),
  };

  const dashboardUsersQuery = useQuery({
    queryKey: adminQueryKeys.users(currentUserId, { page: 1, limit: 1 }),
    queryFn: () => getAdminUsers({ page: 1, limit: 1 }),
    enabled: section === 'dashboard',
  });
  const dashboardCoursesQuery = useQuery({
    queryKey: adminQueryKeys.pendingCourses(currentUserId, { page: 1, limit: 3 }),
    queryFn: () => getAdminPendingCourses({ page: 1, limit: 3 }),
    enabled: section === 'dashboard',
  });
  const dashboardReportsQuery = useQuery({
    queryKey: adminQueryKeys.moderationReports(currentUserId, { status: 'pending', page: 1, limit: 3 }),
    queryFn: () => getAdminModerationReports({ status: 'pending', page: 1, limit: 3 }),
    enabled: section === 'dashboard',
  });

  const usersQuery = useQuery({
    queryKey: adminQueryKeys.users(currentUserId, userParams),
    queryFn: () => getAdminUsers(userParams),
    enabled: section === 'users',
  });
  const pendingCoursesQuery = useQuery({
    queryKey: adminQueryKeys.pendingCourses(currentUserId, { page: coursePage, limit: PAGE_SIZE }),
    queryFn: () => getAdminPendingCourses({ page: coursePage, limit: PAGE_SIZE }),
    enabled: section === 'approvals',
  });
  const moderationReportsQuery = useQuery({
    queryKey: adminQueryKeys.moderationReports(currentUserId, reportParams),
    queryFn: () => getAdminModerationReports(reportParams),
    enabled: section === 'moderation',
  });

  const invalidateAdminData = () => queryClient.invalidateQueries({ queryKey: adminQueryKeys.all });
  const roleMutation = useMutation({
    mutationFn: (input: { userId: string; role: AdminRole; action: 'assign' | 'revoke' }) => updateAdminUserRole(input.userId, input.role, input.action),
    onSuccess: invalidateAdminData,
  });
  const suspensionMutation = useMutation({
    mutationFn: (input: { userId: string; suspended: boolean }) => setAdminUserSuspended(input.userId, input.suspended),
    onSuccess: async () => {
      await invalidateAdminData();
      setPendingSuspension(null);
    },
  });
  const courseReviewMutation = useMutation({
    mutationFn: (input: { courseId: string; decision: 'approved' | 'rejected'; comment?: string }) => reviewAdminCourse(input.courseId, {
      decision: input.decision,
      ...(input.comment ? { comment: input.comment } : {}),
    }),
    onSuccess: async () => {
      await invalidateAdminData();
      await queryClient.invalidateQueries({ queryKey: courseQueryKeys.all });
      setSelectedCourse(null);
      setCourseReviewComment('');
    },
  });
  const moderationReviewMutation = useMutation({
    mutationFn: (input: { reportId: string; decision: 'resolve' | 'dismiss'; resolutionNote?: string }) => reviewAdminModerationReport(input.reportId, {
      decision: input.decision,
      ...(input.resolutionNote ? { resolution_note: input.resolutionNote } : {}),
    }),
    onSuccess: async () => {
      await invalidateAdminData();
      await queryClient.invalidateQueries({ queryKey: studentDiscussionQueryKeys.all });
      setSelectedReport(null);
      setResolutionNote('');
    },
  });

  const users = usersQuery.data?.users ?? [];
  const pendingCourses = pendingCoursesQuery.data?.courses ?? [];
  const moderationReports = moderationReportsQuery.data?.reports ?? [];
  const selectedUser = users.find((user) => user.id === selectedUserId) ?? null;
  const dashboardUserCount = dashboardUsersQuery.data?.pagination.total;
  const dashboardPendingCount = dashboardCoursesQuery.data?.pagination.total;
  const dashboardReportCount = dashboardReportsQuery.data?.pagination.total;

  const closeUserModal = () => {
    setSelectedUserId(null);
    roleMutation.reset();
  };

  const handleRoleChange = (user: AdminUserRecord, role: AdminRole) => {
    if (!canManageAdminUser(currentUserId, user)) return;
    roleMutation.mutate({ userId: user.id, role, action: getAdminRoleAction(user.roles, role) });
  };

  const submitSuspension = () => {
    if (!pendingSuspension) return;
    suspensionMutation.mutate({ userId: pendingSuspension.user.id, suspended: pendingSuspension.suspended });
  };

  const submitCourseReview = (decision: 'approved' | 'rejected') => {
    if (!selectedCourse) return;
    courseReviewMutation.mutate({
      courseId: selectedCourse.id,
      decision,
      ...(courseReviewComment.trim() ? { comment: courseReviewComment.trim() } : {}),
    });
  };

  const submitReportReview = (decision: 'resolve' | 'dismiss') => {
    if (!selectedReport) return;
    moderationReviewMutation.mutate({
      reportId: selectedReport.id,
      decision,
      ...(resolutionNote.trim() ? { resolutionNote: resolutionNote.trim() } : {}),
    });
  };

  return (
    <div className="screen-page admin-page">
      <AdminHero section={section} />

      {section === 'dashboard' ? (
        <>
          <div className="admin-demo-note"><ShieldCheck size={15} /><span>Counts below come from the authenticated tenant's API records. Role, account status, approvals and report actions are enforced by the backend.</span></div>
          <section className="admin-metrics-grid" aria-label="Platform summary">
            <MetricCard label="Tenant users" value={dashboardUsersQuery.isError ? 'Unavailable' : dashboardUsersQuery.isPending ? '…' : dashboardUserCount ?? 0} note="Registered accounts" icon={Users} tone="violet" />
            <MetricCard label="Pending approvals" value={dashboardCoursesQuery.isError ? 'Unavailable' : dashboardCoursesQuery.isPending ? '…' : dashboardPendingCount ?? 0} note="Courses awaiting review" icon={BookOpen} tone="cyan" />
            <MetricCard label="Open reports" value={dashboardReportsQuery.isError ? 'Unavailable' : dashboardReportsQuery.isPending ? '…' : dashboardReportCount ?? 0} note="Discussion reports under review" icon={MessageSquareWarning} tone="pink" />
          </section>
          <section className="admin-overview-grid">
            <article className="admin-panel admin-quick-panel">
              <PanelHeading eyebrow="ADMIN TOOLS" title="Workspace actions" />
              <div className="admin-quick-links">
                <Link to="/admin/users" className="admin-quick-link"><span className="admin-quick-icon violet"><Users size={20} /></span><span><strong>Manage users</strong><small>Search accounts and update roles or access</small></span><ArrowRight size={16} /></Link>
                <Link to="/admin/courses/pending" className="admin-quick-link"><span className="admin-quick-icon cyan"><ShieldCheck size={20} /></span><span><strong>Review courses</strong><small>{dashboardPendingCount ?? '—'} waiting for a decision</small></span><ArrowRight size={16} /></Link>
                <Link to="/admin/moderation" className="admin-quick-link"><span className="admin-quick-icon pink"><MessageSquareWarning size={20} /></span><span><strong>Moderate discussions</strong><small>{dashboardReportCount ?? '—'} reports under review</small></span><ArrowRight size={16} /></Link>
              </div>
            </article>
            <article className="admin-panel admin-approval-preview">
              <PanelHeading eyebrow="GOVERNANCE" title="Pending course approvals" action={<Link className="admin-text-link" to="/admin/courses/pending">View queue <ArrowRight size={14} /></Link>} />
              {dashboardCoursesQuery.isPending ? <p className="admin-live-loading">Loading course queue…</p> : dashboardCoursesQuery.isError ? <p className="admin-inline-error">{getApiErrorMessage(dashboardCoursesQuery.error, 'The pending course queue could not be loaded.')}</p> : dashboardCoursesQuery.data?.courses.length ? <div className="admin-compact-list">{dashboardCoursesQuery.data.courses.map((course) => <div className="admin-compact-row" key={course.id}><span className="admin-course-mark"><BookOpen size={17} /></span><span className="admin-compact-copy"><strong>{course.title}</strong><small>By {course.instructor_name} · {course.category ?? 'Category unavailable'}</small></span><button className="admin-button admin-button-secondary admin-button-small" type="button" onClick={() => { setSelectedCourse(course); setCourseReviewComment(''); }}>Review</button></div>)}</div> : <p className="admin-empty-inline">No courses are awaiting review.</p>}
            </article>
            <article className="admin-panel admin-moderation-preview">
              <PanelHeading eyebrow="COMMUNITY SAFETY" title="Open discussion reports" action={<Link className="admin-text-link" to="/admin/moderation">View reports <ArrowRight size={14} /></Link>} />
              {dashboardReportsQuery.isPending ? <p className="admin-live-loading">Loading moderation reports…</p> : dashboardReportsQuery.isError ? <p className="admin-inline-error">{getApiErrorMessage(dashboardReportsQuery.error, 'Moderation reports could not be loaded.')}</p> : dashboardReportsQuery.data?.reports.length ? <div className="admin-compact-list">{dashboardReportsQuery.data.reports.map((report) => <div className="admin-compact-row" key={report.id}><span className="admin-report-type-icon"><MessageSquareWarning size={17} /></span><span className="admin-compact-copy"><strong>{report.course.title}</strong><small>{report.reason} · reported by {report.reporter.full_name}</small></span><button className="admin-button admin-button-secondary admin-button-small" type="button" onClick={() => { setSelectedReport(report); setResolutionNote(''); }}>Review</button></div>)}</div> : <p className="admin-empty-inline">No discussion reports are awaiting review.</p>}
            </article>
          </section>
          <div className="admin-revenue-note"><CircleAlert size={17} /><div><strong>Analytics unavailable</strong><span>Platform metrics and revenue remain disabled while GAP-09 definitions and payment data are unresolved. No sample figures are displayed.</span></div></div>
        </>
      ) : null}

      {section === 'users' ? (
        <section className="admin-panel admin-table-panel">
          <PanelHeading eyebrow="ACCOUNTS & ROLES" title="Tenant user directory" action={<span className="admin-result-count">{usersQuery.data?.pagination.total ?? '—'} accounts</span>} />
          <div className="admin-table-tools">
            <label className="admin-search"><Search size={17} /><input value={userSearch} onChange={(event) => { setUserSearch(event.target.value); setUserPage(1); }} placeholder="Search name or email" aria-label="Search users" /></label>
            <label className="admin-filter-label"><span>Role</span><select value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value as typeof roleFilter); setUserPage(1); }}><option value="all">All roles</option><option value="student">Student</option><option value="instructor">Instructor</option><option value="admin">Admin</option></select></label>
            <label className="admin-filter-label"><span>Status</span><select value={userStatusFilter} onChange={(event) => { setUserStatusFilter(event.target.value as typeof userStatusFilter); setUserPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
          </div>
          {usersQuery.isPending ? <p className="admin-live-loading">Loading tenant users…</p> : usersQuery.isError ? <ErrorState message={getApiErrorMessage(usersQuery.error, 'Tenant users could not be loaded.')} retry={() => void usersQuery.refetch()} /> : (
            <>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Assigned roles</th><th>Status</th><th>Managed courses</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
                {users.map((user) => {
                  const canManage = canManageAdminUser(currentUserId, user);
                  return <tr key={user.id}>
                    <td><span className="admin-user-cell"><span className="admin-avatar">{getAdminUserInitials(user.full_name)}</span><span><strong>{user.full_name}</strong><small>{user.email}</small></span></span></td>
                    <td><div className="admin-role-tags">{user.roles.length ? user.roles.map((role) => <span className="admin-role-tag" key={role}>{formatAdminRole(role)}</span>) : <span className="admin-role-tag is-empty">No role</span>}</div></td>
                    <td><StatusPill tone={user.status === 'active' ? 'success' : 'danger'}>{formatAdminUserStatus(user.status)}</StatusPill></td>
                    <td>{getManagedCourseCount(user)}</td>
                    <td>{formatAdminDate(user.joined_at)}</td>
                    <td><div className="admin-row-actions"><button className="admin-button admin-button-secondary admin-button-small" type="button" onClick={() => { setSelectedUserId(user.id); roleMutation.reset(); }}>Manage roles</button>{canManage ? <button className="admin-button admin-button-ghost admin-button-small" type="button" onClick={() => { setPendingSuspension({ user, suspended: user.status === 'active' }); suspensionMutation.reset(); }}>{user.status === 'active' ? 'Suspend' : 'Reactivate'}</button> : <span className="admin-protected-label">Your account</span>}</div></td>
                  </tr>;
                })}
              </tbody></table></div>
              {users.length === 0 ? <EmptyState title="No matching users" message="Try changing the search or filters." icon={Users} /> : null}
              <Pagination page={userPage} totalPages={pageCount(usersQuery.data?.pagination.total_pages)} onChange={setUserPage} />
            </>
          )}
          <p className="admin-panel-footnote">Role changes and suspensions are applied by the tenant-scoped backend. Suspending an account revokes its active refresh sessions. Account deletion is not available.</p>
          {roleMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(roleMutation.error, 'The role change could not be saved.')}</p> : null}
        </section>
      ) : null}

      {section === 'approvals' ? (
        <section className="admin-panel admin-approval-panel">
          <PanelHeading eyebrow="INSTRUCTOR SUBMISSIONS" title="Pending course queue" action={<span className="admin-result-count">{pendingCoursesQuery.data?.pagination.total ?? '—'} awaiting review</span>} />
          {pendingCoursesQuery.isPending ? <p className="admin-live-loading">Loading pending courses…</p> : pendingCoursesQuery.isError ? <ErrorState message={getApiErrorMessage(pendingCoursesQuery.error, 'Pending courses could not be loaded.')} retry={() => void pendingCoursesQuery.refetch()} /> : (
            <>
              <div className="admin-approval-list">{pendingCourses.map((course) => <article className="admin-approval-card" key={course.id}>
                <div className="admin-approval-card-top"><span className="admin-course-mark large"><BookOpen size={20} /></span><div className="admin-approval-title"><h3>{course.title}</h3><p>Submitted by {course.instructor_name} · {course.instructor_email}</p></div><StatusPill tone="warning">Pending</StatusPill></div>
                <p className="admin-approval-summary">{course.description || 'No course description was provided.'}</p>
                <div className="admin-approval-meta"><span>{course.category ?? 'Category not specified'}</span><span>{course.difficulty ?? 'Difficulty not specified'}</span><span>Submitted {formatAdminDate(course.submitted_at)}</span></div>
                <div className="admin-approval-meta"><span>{formatAdminCoursePrice(course.price)}</span></div>
                <div className="admin-approval-actions"><button className="admin-button admin-button-secondary" type="button" onClick={() => { setSelectedCourse(course); setCourseReviewComment(''); }}>Review details</button><button className="admin-button admin-button-danger" type="button" onClick={() => { setSelectedCourse(course); setCourseReviewComment(''); }}>Reject</button><button className="admin-button admin-button-primary" type="button" onClick={() => { setSelectedCourse(course); setCourseReviewComment(''); }}>Approve course</button></div>
              </article>)}</div>
              {pendingCourses.length === 0 ? <EmptyState title="No courses awaiting review" message="New instructor submissions will appear here." icon={ShieldCheck} /> : null}
              <Pagination page={coursePage} totalPages={pageCount(pendingCoursesQuery.data?.pagination.total_pages)} onChange={setCoursePage} />
            </>
          )}
          <p className="admin-panel-footnote">This API returns pending submissions only. Approved and rejected history is not exposed by the current backend. Paid pricing is informational; checkout remains disabled.</p>
          {courseReviewMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(courseReviewMutation.error, 'The course decision could not be saved.')}</p> : null}
        </section>
      ) : null}

      {section === 'moderation' ? (
        <section className="admin-panel admin-moderation-panel">
          <PanelHeading eyebrow="REPORTED DISCUSSIONS" title="Course discussion reports" action={<label className="admin-filter-label"><span>Status</span><select value={reportFilter} onChange={(event) => { setReportFilter(event.target.value as typeof reportFilter); setReportPage(1); }}><option value="pending">Under review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option><option value="all">All reports</option></select></label>} />
          {moderationReportsQuery.isPending ? <p className="admin-live-loading">Loading moderation reports…</p> : moderationReportsQuery.isError ? <ErrorState message={getApiErrorMessage(moderationReportsQuery.error, 'Moderation reports could not be loaded.')} retry={() => void moderationReportsQuery.refetch()} /> : (
            <>
              <div className="admin-report-list">{moderationReports.map((report) => <article className="admin-report-card" key={report.id}>
                <div className="admin-report-card-heading"><div className="admin-report-type-icon"><MessageSquareWarning size={19} /></div><div className="admin-report-card-title"><h3>Discussion post reported in {report.course.title}</h3><p>Reported by {report.reporter.full_name} · {formatAdminDate(report.created_at)}</p></div><StatusPill tone={report.status === 'resolved' ? 'success' : report.status === 'dismissed' ? 'neutral' : 'warning'}>{formatAdminModerationStatus(report.status)}</StatusPill></div>
                <p className="admin-report-excerpt">“{report.post.content}”</p>
                <div className="admin-report-meta"><span>Thread: {report.thread.title}</span><span>Reason: {report.reason}</span><span>{report.post.is_hidden ? 'Post hidden' : 'Post visible'}</span></div>
                <div className="admin-approval-actions"><button className="admin-button admin-button-secondary" type="button" onClick={() => { setSelectedReport(report); setResolutionNote(report.resolution_note ?? ''); }}>Review report</button>{report.status === 'pending' ? <><button className="admin-button admin-button-ghost" type="button" onClick={() => { setSelectedReport(report); setResolutionNote(''); }}>Dismiss report</button><button className="admin-button admin-button-primary" type="button" onClick={() => { setSelectedReport(report); setResolutionNote(''); }}>Resolve & hide post</button></> : null}</div>
              </article>)}</div>
              {moderationReports.length === 0 ? <EmptyState title="No reports in this view" message="There are no discussion reports matching this status." icon={CheckCircle2} /> : null}
              <Pagination page={reportPage} totalPages={pageCount(moderationReportsQuery.data?.pagination.total_pages)} onChange={setReportPage} />
            </>
          )}
          <p className="admin-panel-footnote">Resolving a report hides the reported post. Dismissing a report leaves the post unchanged. Decisions are recorded by the backend.</p>
          {moderationReviewMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(moderationReviewMutation.error, 'The moderation decision could not be saved.')}</p> : null}
        </section>
      ) : null}

      {section === 'analytics' ? (
        <section className="admin-panel admin-analytics-unavailable">
          <div className="admin-unavailable-icon"><ActivityIcon /></div>
          <span className="admin-eyebrow">GAP-09 · OWNER DEFINITIONS REQUIRED</span>
          <h2>Platform analytics are not available yet</h2>
          <p>The analytics endpoint intentionally returns 503 until the product owner confirms definitions for active users, enrollment windows, completion, drop-off, quiz averages, time-on-task, revenue cohorts, timezone and currency.</p>
          <p>No illustrative activity, completion or revenue values are shown as real platform data.</p>
          <Link className="admin-button admin-button-secondary" to="/admin/dashboard">Return to Admin Dashboard</Link>
        </section>
      ) : null}

      {selectedUser ? <AdminModal title="Manage account roles" description={`Role assignments for ${selectedUser.full_name}. The backend controls tenant boundaries and preserves required account-role safeguards.`} onClose={closeUserModal}>
        <div className="admin-detail-user"><span className="admin-avatar large">{getAdminUserInitials(selectedUser.full_name)}</span><div><strong>{selectedUser.full_name}</strong><span>{selectedUser.email}</span></div><StatusPill tone={selectedUser.status === 'active' ? 'success' : 'danger'}>{formatAdminUserStatus(selectedUser.status)}</StatusPill></div>
        <dl className="admin-detail-grid"><div><dt>Joined</dt><dd>{formatAdminDate(selectedUser.joined_at)}</dd></div><div><dt>Managed courses</dt><dd>{getManagedCourseCount(selectedUser)}</dd></div></dl>
        <div className="admin-role-management-list">{ADMIN_ROLE_OPTIONS.map((option) => {
          const assigned = selectedUser.roles.includes(option.value);
          const isSelf = !canManageAdminUser(currentUserId, selectedUser);
          const canRevoke = canRevokeAdminRole(selectedUser.roles, option.value);
          return <div className="admin-role-management-row" key={option.value}><span><strong>{option.label}</strong><small>{assigned ? 'Currently assigned' : 'Not assigned'}{assigned && !canRevoke ? ' · at least one role must remain' : ''}</small></span><button className={`admin-button admin-button-small ${assigned ? 'admin-button-danger' : 'admin-button-secondary'}`} type="button" disabled={isSelf || roleMutation.isPending || (assigned && !canRevoke)} onClick={() => handleRoleChange(selectedUser, option.value)}>{roleMutation.isPending ? 'Saving…' : assigned ? canRevoke ? 'Remove role' : 'Required role' : 'Assign role'}</button></div>;
        })}</div>
        {canManageAdminUser(currentUserId, selectedUser) ? null : <p className="admin-panel-footnote">Your own account cannot be changed from this screen.</p>}
        {roleMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(roleMutation.error, 'The role change could not be saved.')}</p> : null}
        <div className="admin-modal-actions"><button className="admin-button admin-button-secondary" type="button" onClick={closeUserModal}>Close</button></div>
      </AdminModal> : null}

      {pendingSuspension ? <AdminModal title={pendingSuspension.suspended ? 'Suspend account?' : 'Reactivate account?'} description={`${pendingSuspension.user.full_name} will be ${pendingSuspension.suspended ? 'suspended' : 'reactivated'} in the tenant.`} onClose={() => { setPendingSuspension(null); suspensionMutation.reset(); }}>
        <div className="admin-warning-box"><CircleAlert size={19} /><span>{pendingSuspension.suspended ? 'Suspending disables the account and revokes its active refresh sessions. The person will no longer be able to continue authenticated sessions.' : 'Reactivating enables the account again. It does not restore previously revoked refresh sessions.'}</span></div>
        {suspensionMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(suspensionMutation.error, 'The account status could not be changed.')}</p> : null}
        <div className="admin-modal-actions"><button className="admin-button admin-button-secondary" type="button" onClick={() => { setPendingSuspension(null); suspensionMutation.reset(); }}>Cancel</button><button className="admin-button admin-button-primary" type="button" disabled={suspensionMutation.isPending} onClick={submitSuspension}>{suspensionMutation.isPending ? 'Saving…' : pendingSuspension.suspended ? 'Suspend account' : 'Reactivate account'}</button></div>
      </AdminModal> : null}

      {selectedCourse ? <AdminModal title="Review course submission" description="This queue contains pending courses from the authenticated tenant. Your decision is recorded by the backend and sent to the instructor." onClose={() => { setSelectedCourse(null); courseReviewMutation.reset(); }}>
        <div className="admin-review-course"><span className="admin-course-mark large"><BookOpen size={21} /></span><div><h3>{selectedCourse.title}</h3><p>{selectedCourse.instructor_name} · {selectedCourse.instructor_email}</p></div></div>
        <p className="admin-review-description">{selectedCourse.description || 'No course description was provided.'}</p>
        <div className="admin-review-facts"><span>{selectedCourse.category ?? 'Category not specified'}</span><span>{selectedCourse.difficulty ?? 'Difficulty not specified'}</span><span>{formatAdminDate(selectedCourse.submitted_at)}</span><span>{formatAdminCoursePrice(selectedCourse.price)}</span></div>
        <label className="admin-form-label">Reviewer comment (optional)<textarea rows={3} maxLength={2000} value={courseReviewComment} onChange={(event) => setCourseReviewComment(event.target.value)} placeholder="Add a note for the instructor…" /></label>
        {courseReviewMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(courseReviewMutation.error, 'The course decision could not be saved.')}</p> : null}
        <div className="admin-modal-actions"><button className="admin-button admin-button-secondary" type="button" onClick={() => { setSelectedCourse(null); courseReviewMutation.reset(); }}>Cancel</button><button className="admin-button admin-button-danger" type="button" disabled={courseReviewMutation.isPending} onClick={() => submitCourseReview('rejected')}>Reject</button><button className="admin-button admin-button-primary" type="button" disabled={courseReviewMutation.isPending} onClick={() => submitCourseReview('approved')}>{courseReviewMutation.isPending ? 'Saving…' : 'Approve course'}</button></div>
      </AdminModal> : null}

      {selectedReport ? <AdminModal title="Review reported discussion" description="Review the reported post and record an outcome. Resolving a report hides the post." onClose={() => { setSelectedReport(null); moderationReviewMutation.reset(); }}>
        <div className="admin-report-review-meta"><StatusPill tone={selectedReport.post.is_hidden ? 'danger' : 'neutral'}>{selectedReport.post.is_hidden ? 'Post hidden' : 'Post visible'}</StatusPill><StatusPill tone={selectedReport.status === 'resolved' ? 'success' : selectedReport.status === 'dismissed' ? 'neutral' : 'warning'}>{formatAdminModerationStatus(selectedReport.status)}</StatusPill></div>
        <blockquote className="admin-report-quote">{selectedReport.post.content}</blockquote>
        <dl className="admin-detail-grid"><div><dt>Course</dt><dd>{selectedReport.course.title}</dd></div><div><dt>Thread</dt><dd>{selectedReport.thread.title}</dd></div><div><dt>Reported by</dt><dd>{selectedReport.reporter.full_name}</dd></div><div><dt>Reason</dt><dd>{selectedReport.reason}</dd></div><div><dt>Reported</dt><dd>{formatAdminDate(selectedReport.created_at)}</dd></div></dl>
        {selectedReport.status === 'pending' ? <label className="admin-form-label">Resolution note (optional)<textarea rows={3} maxLength={2000} value={resolutionNote} onChange={(event) => setResolutionNote(event.target.value)} placeholder="Add a moderation note…" /></label> : selectedReport.resolution_note ? <p className="admin-review-comment"><strong>Resolution note:</strong> {selectedReport.resolution_note}</p> : null}
        {moderationReviewMutation.isError ? <p className="admin-inline-error" role="alert">{getApiErrorMessage(moderationReviewMutation.error, 'The moderation decision could not be saved.')}</p> : null}
        <div className="admin-modal-actions"><button className="admin-button admin-button-secondary" type="button" onClick={() => { setSelectedReport(null); moderationReviewMutation.reset(); }}>Close</button>{selectedReport.status === 'pending' ? <><button className="admin-button admin-button-ghost" type="button" disabled={moderationReviewMutation.isPending} onClick={() => submitReportReview('dismiss')}>Dismiss report</button><button className="admin-button admin-button-primary" type="button" disabled={moderationReviewMutation.isPending} onClick={() => submitReportReview('resolve')}>{moderationReviewMutation.isPending ? 'Saving…' : 'Resolve & hide post'}</button></> : null}</div>
      </AdminModal> : null}
    </div>
  );
}

function ActivityIcon() {
  return <Clock3 size={30} />;
}
