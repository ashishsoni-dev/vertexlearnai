import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import type { RoleName } from '../types';

interface AuthRoleGateProps {
  role: RoleName;
}

export function AuthRoleGate({ role }: AuthRoleGateProps) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (status === 'loading') {
    return (
      <section className="role-gate-panel" aria-live="polite">
        <p className="eyebrow">SECURE SESSION</p>
        <h1>Checking your session</h1>
        <p>Please wait while we verify your account with the learning service.</p>
      </section>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  }

  if (!user.roles.includes(role)) {
    return (
      <section className="role-gate-panel" role="alert">
        <p className="eyebrow">ACCESS RESTRICTED</p>
        <h1>This workspace is not assigned to your account</h1>
        <p>Your available workspace access is determined by the roles assigned to your account.</p>
        <Link className="button button-primary" to={`/${user.role}/dashboard`}>
          Open your workspace
        </Link>
      </section>
    );
  }

  return <Outlet />;
}
