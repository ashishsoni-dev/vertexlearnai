import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppProviders } from './app/providers';
import { AppRouter } from './routes/AppRouter';
import { bootstrapAuthSession } from './services/api/authApi';
import { useUIStore } from './store/useUIStore';

function AuthSessionBootstrap() {
  useEffect(() => {
    void bootstrapAuthSession();
  }, []);

  return null;
}

function ThemeSynchronizer() {
  const theme = useUIStore((state) => state.theme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  return null;
}

export default function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AuthSessionBootstrap />
        <ThemeSynchronizer />
        <AppRouter />
      </BrowserRouter>
    </AppProviders>
  );
}
