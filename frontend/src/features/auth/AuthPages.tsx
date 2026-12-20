import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, BrainCircuit, CheckCircle2, Eye, EyeOff, Info, LockKeyhole, Mail, Play, ShieldCheck, Sparkles, UserRound, } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/shared/Button';
import { BrandMark } from '../../components/shared/BrandMark';
import { login, register } from '../../services/api/authApi';
import { getApiErrorMessage } from '../../services/api/client';
import { useAuthStore } from '../../store/useAuthStore';
import type { RoleName } from '../../types';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';

type AuthVariant = 'login' | 'register' | 'forgot';

interface AuthFrameProps {
  variant: AuthVariant;
  title: string;
  description: string;
  children: ReactNode;
}

const showcaseContent = {
  login: {
    eyebrow: 'YOUR LEARNING JOURNEY CONTINUES',
    title: 'Welcome back.',
    highlight: 'Your next lesson is waiting.',
    description:
      'Pick up where you left off, get help when you need it, and keep building skills at your own pace.',
    points: ['Structured courses and lessons', 'Course-aware AI learning support', 'Progress you can follow'],
  },
  register: {
    eyebrow: 'START WITH ONE SMALL STEP',
    title: 'Make room to grow.',
    highlight: 'Build skills that move you forward.',
    description:
      'Create a Student account and explore a learning space built around clear lessons, practice, and support.',
    points: ['A clear path through every course', 'Practice as you learn', 'One place for your learning activity'],
  },
  forgot: {
    eyebrow: 'ACCOUNT RECOVERY',
    title: 'Let’s get you',
    highlight: 'back to learning.',
    description:
      'Password reset is not connected yet. Contact your platform administrator for help restoring account access.',
    points: ['Your account remains protected', 'No pretend reset request is sent', 'Recovery support is not enabled yet'],
  },
};

function AuthArtwork({ variant }: { variant: AuthVariant }) {
  if (variant === 'forgot') {
    return (
      <div className="auth-artwork auth-artwork--mail" aria-hidden="true">
        <span className="auth-art-orbit auth-art-orbit--one" />
        <span className="auth-art-orbit auth-art-orbit--two" />
        <div className="auth-mail-glow" />
        <div className="auth-mail-card">
          <div className="auth-mail-paper">
            <span />
            <span />
            <span />
            <i><LockKeyhole size={25} /></i>
          </div>
          <div className="auth-mail-envelope">
            <Mail size={104} strokeWidth={1.15} />
          </div>
        </div>
        <span className="auth-mail-caption"><ShieldCheck size={15} /> Account recovery unavailable</span>
      </div>
    );
  }

  return (
    <div className={`auth-artwork auth-artwork--learning auth-artwork--${variant}`} aria-hidden="true">
      <span className="auth-art-orbit auth-art-orbit--one" />
      <span className="auth-art-orbit auth-art-orbit--two" />
      <div className="auth-laptop">
        <div className="auth-laptop-screen">
          <div className="auth-screen-toolbar">
            <span>V</span>
            <i />
            <b />
          </div>
          <div className="auth-screen-content">
            <div className="auth-screen-sidebar"><i /><i /><i /><i /></div>
            <div className="auth-screen-main">
              <span className="auth-screen-line auth-screen-line--short" />
              <div className="auth-screen-video"><span><Play size={22} fill="currentColor" /></span></div>
              <div className="auth-screen-progress"><i /><b /></div>
              <div className="auth-screen-line auth-screen-line--long" />
            </div>
          </div>
        </div>
        <div className="auth-laptop-base" />
      </div>
      {variant === 'register' ? (
        <div className="auth-register-companion-wrap">
          <span className="auth-register-companion-glow" />
          <LearningCompanion size={164} animated className="auth-register-companion" />
        </div>
      ) : (
        <div className="auth-login-companion-wrap">
          <span className="auth-login-companion-glow" />
          <LearningCompanion size={164} animated className="auth-login-companion" />
        </div>
      )}
      <div className="auth-art-float auth-art-float--top"><Sparkles size={16} /> Learn with AI</div>
      <div className="auth-art-float auth-art-float--bottom"><BrainCircuit size={17} /> Course-aware support</div>
    </div>
  );
}

function AuthFrame({ variant, title, description, children }: AuthFrameProps) {
  const content = showcaseContent[variant];

  return (
    <main className={`auth-page page-container auth-page--${variant}`}>
      <section className="auth-showcase" aria-label="VertexLearn AI learning platform">
        <div className="auth-showcase-top">
          <Link to="/"><BrandMark /></Link>
          <span className="auth-showcase-badge"><Sparkles size={13} /> LEARN · BUILD · GROW</span>
        </div>

        <div className="auth-showcase-copy">
          <p className="auth-showcase-eyebrow"><span />{content.eyebrow}</p>
          <h2>{content.title}<br /><span>{content.highlight}</span></h2>
          <p className="auth-showcase-description">{content.description}</p>
          <ul className="auth-showcase-points">
            <li><CheckCircle2 size={16} />{content.points[0]}</li>
            <li><CheckCircle2 size={16} />{content.points[1]}</li>
            <li><CheckCircle2 size={16} />{content.points[2]}</li>
          </ul>
        </div>

        <AuthArtwork variant={variant} />

        <div className="auth-showcase-footer">
          <span className="auth-showcase-footer-icon"><BookOpen size={15} /></span>
          <span>Learning should feel possible, at every stage.</span>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-card-topline">
          <Link to="/" className="auth-back"><ArrowLeft size={15} /> Back to home</Link>
          <span className="auth-demo-pill"><ShieldCheck size={13} /> SECURE SESSION</span>
        </div>


        <div className="auth-card-heading">
          <span className="auth-card-icon"><LockKeyhole size={20} /></span>
          <p className="eyebrow">VERTEXLEARN AI</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>

        <div className="auth-demo-note" role="note">
          <Info size={16} />
          <span>{variant === 'forgot' ? 'Account recovery is not enabled in the current integration.' : 'Use your account credentials. Authentication is handled by the LMS API.'}</span>
        </div>

        {children}
      </section>
    </main>
  );
}

interface AuthTextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  icon: ReactNode;
  type?: 'text' | 'email';
  autoComplete?: string;
}

function AuthTextField({
  label,
  value,
  onChange,
  placeholder,
  icon,
  type = 'text',
  autoComplete = 'off',
}: AuthTextFieldProps) {
  return (
    <label className="auth-field">
      <span className="auth-field-label">{label}</span>
      <span className="auth-input-shell">
        <span className="auth-input-icon">{icon}</span>
        <input
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
        />
      </span>
    </label>
  );
}

interface AuthPasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete?: string;
}

function AuthPasswordField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete = 'off',
}: AuthPasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <label className="auth-field">
      <span className="auth-field-label">{label}</span>
      <span className="auth-input-shell">
        <span className="auth-input-icon"><LockKeyhole size={17} /></span>
        <input
          type={isVisible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          className="auth-password-toggle"
          onClick={() => setIsVisible((visible) => !visible)}
          aria-label={isVisible ? 'Hide password' : 'Show password'}
        >
          {isVisible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </label>
  );
}

function workspacePathForRole(role: RoleName): string {
  return `/${role}/dashboard`;
}

function getSafeReturnPath(value: unknown, roles: RoleName[]): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  const requestedRole = value.split('/')[1];
  if (requestedRole && roles.includes(requestedRole as RoleName)) return value;
  return null;
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const authStatus = useAuthStore((state) => state.status);
  const navigate = useNavigate();
  const location = useLocation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setIsSubmitting(true);

    void login({ email: email.trim(), password })
      .then((user) => {
        const returnPath = getSafeReturnPath(
          (location.state as { from?: unknown } | null)?.from,
          user.roles,
        );
        navigate(returnPath ?? workspacePathForRole(user.role), { replace: true });
      })
      .catch((error: unknown) => {
        setMessage(getApiErrorMessage(error, 'Unable to sign in. Please try again.'));
      })
      .finally(() => setIsSubmitting(false));
  }

  const sessionNotice = (location.state as { notice?: unknown } | null)?.notice;

  return (
    <AuthFrame
      variant="login"
      title="Welcome back"
      description="Sign in to your account and continue your learning journey."
    >
      <form className="auth-form" onSubmit={submit} autoComplete="on">
        {typeof sessionNotice === 'string' ? (
          <p className="auth-form-feedback auth-form-feedback--error" role="status">{sessionNotice}</p>
        ) : null}

        <AuthTextField
          label="Email address"
          value={email}
          onChange={setEmail}
          placeholder="Enter your email address"
          icon={<Mail size={17} />}
          type="email"
          autoComplete="username"
        />

        <AuthPasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="Enter your password"
          autoComplete="current-password"
        />

        <div className="auth-form-row auth-form-row--right">
          <Link to="/forgot-password" className="auth-inline-link">Forgot password?</Link>
        </div>

        {message ? <p className="auth-form-feedback auth-form-feedback--error" role="alert">{message}</p> : null}
        {authStatus === 'loading' ? <p className="auth-helper-text" role="status">Checking for an existing session…</p> : null}

        <Button type="submit" fullWidth className="auth-submit" icon={<ArrowRight size={18} />} disabled={isSubmitting || authStatus === 'loading'}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>

        <p className="auth-bottom-text">New to the platform? <Link to="/register">Create a student account</Link></p>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const authStatus = useAuthStore((state) => state.status);
  const navigate = useNavigate();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');

    if (password !== confirmPassword) {
      setMessage('Your passwords do not match. Please check both fields.');
      return;
    }

    if (password.length < 12) {
      setMessage('Password must contain at least 12 characters.');
      return;
    }

    setIsSubmitting(true);
    void register({ full_name: name.trim(), email: email.trim(), password })
      .then((user) => {
        navigate(workspacePathForRole(user.role), { replace: true });
      })
      .catch((error: unknown) => {
        setMessage(getApiErrorMessage(error, 'Unable to create your account. Please try again.'));
      })
      .finally(() => setIsSubmitting(false));
  }

  return (
    <AuthFrame
      variant="register"
      title="Create your account"
      description="Create a Student account to begin learning with VertexLearn AI."
    >
      <form className="auth-form auth-form--register" onSubmit={submit} autoComplete="on">
        <AuthTextField
          label="Full name"
          value={name}
          onChange={setName}
          placeholder="Enter your full name"
          icon={<UserRound size={17} />}
          autoComplete="name"
        />

        <AuthTextField
          label="Email address"
          value={email}
          onChange={setEmail}
          placeholder="Enter your email address"
          icon={<Mail size={17} />}
          type="email"
          autoComplete="email"
        />

        <AuthPasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          placeholder="Create a password (12+ characters)"
          autoComplete="new-password"
        />

        <AuthPasswordField
          label="Confirm password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="Enter your password again"
          autoComplete="new-password"
        />

        {message ? <p className="auth-form-feedback auth-form-feedback--error" role="alert">{message}</p> : null}
        {authStatus === 'loading' ? <p className="auth-helper-text" role="status">Checking for an existing session…</p> : null}

        <Button type="submit" fullWidth className="auth-submit" icon={<ArrowRight size={18} />} disabled={isSubmitting || authStatus === 'loading'}>
          {isSubmitting ? 'Creating account…' : 'Create student account'}
        </Button>

        <p className="auth-helper-text">Public registration always assigns the Student role. Instructor and Admin roles cannot be selected here.</p>
        <p className="auth-bottom-text">Already have an account? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  return (
    <AuthFrame
      variant="forgot"
      title="Reset your password"
      description="Account recovery is not available through the current LMS API."
    >
      <div className="auth-reset-confirmation" role="note">
        <span className="auth-reset-confirmation-icon"><Info size={21} /></span>
        <div>
          <strong>Password reset is not connected yet</strong>
          <p>No reset email has been sent. Contact your platform administrator for help restoring access.</p>
        </div>
      </div>
      <Link to="/login" className="auth-return-link"><ArrowLeft size={15} /> Back to sign in</Link>
    </AuthFrame>
  );
}
