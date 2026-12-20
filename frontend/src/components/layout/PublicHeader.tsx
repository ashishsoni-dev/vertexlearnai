import { useState } from 'react';
import { ArrowRight, BookOpen, LayoutDashboard, LogOut, Menu, Search, X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { BrandMark } from '../shared/BrandMark';
import { ThemeToggle } from '../shared/ThemeToggle';
import { logout } from '../../services/api/authApi';
import { useAuthStore } from '../../store/useAuthStore';

export function PublicHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  function closeMobileMenu() {
    setMobileMenuOpen(false);
  }

  function handleSignOut() {
    closeMobileMenu();
    // logout() clears the in-memory session even if the server request fails.
    void logout().catch(() => undefined);
  }

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Link to="/" className="brand-link" onClick={closeMobileMenu}>
          <BrandMark />
        </Link>

        <nav className="public-nav" aria-label="Main navigation">
          <NavLink to="/courses">Courses</NavLink>
          <NavLink to="/programs">Programs</NavLink>
          <NavLink to="/for-instructors">For Instructors</NavLink>
          <NavLink to="/resources">Resources</NavLink>
        </nav>

        <div className="public-header-actions">
          <Link to="/courses" className="public-search-button" aria-label="Search courses"><Search size={20} /></Link>
          <ThemeToggle />
          {authStatus === 'loading' ? null : isAuthenticated && user ? (
            <>
              <Link className="header-signin header-dashboard" to={`/${user.role}/dashboard`}>
                <LayoutDashboard size={16} aria-hidden="true" /> Dashboard
              </Link>
              <button type="button" className="button button-primary header-cta" onClick={handleSignOut}>
                <LogOut size={16} /> Sign out
              </button>
            </>
          ) : (
            <>
              <Link className="header-signin" to="/login">Log In</Link>
              <Link to="/register" className="button button-primary header-cta">
                Get Started <ArrowRight size={16} />
              </Link>
            </>
          )}
          <button
            type="button"
            className="public-menu-button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-navigation"
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>

      <nav id="public-mobile-navigation" className={`public-mobile-nav${mobileMenuOpen ? ' is-open' : ''}`} aria-label="Mobile navigation" aria-hidden={!mobileMenuOpen}>
        <NavLink to="/courses" onClick={closeMobileMenu}><BookOpen size={17} /> Courses</NavLink>
        <NavLink to="/programs" onClick={closeMobileMenu}>Programs</NavLink>
        <NavLink to="/for-instructors" onClick={closeMobileMenu}>For Instructors</NavLink>
        <NavLink to="/resources" onClick={closeMobileMenu}>Resources</NavLink>
        {authStatus === 'loading' ? null : isAuthenticated && user ? (
          <>
            <Link to={`/${user.role}/dashboard`} onClick={closeMobileMenu}>
              <LayoutDashboard size={17} aria-hidden="true" /> Dashboard
            </Link>
            <button type="button" className="public-mobile-signout" onClick={handleSignOut}>
              <LogOut size={17} /> Sign out
            </button>
          </>
        ) : (
          <>
            <Link to="/login" onClick={closeMobileMenu}>Log In</Link>
            <Link to="/register" className="mobile-nav-cta" onClick={closeMobileMenu}>Get Started <ArrowRight size={16} /></Link>
          </>
        )}
      </nav>
    </header>
  );
}
