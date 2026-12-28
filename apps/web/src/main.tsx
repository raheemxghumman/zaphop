import '@fontsource-variable/mona-sans/wdth.css';
import './styles/tokens.css';
import './styles/base.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router';
import { startHop } from './lib/hop';
import { watchTheme } from './lib/theme';
import { embedded } from './platform/native';

const Landing = lazy(() => import('./pages/Landing'));
const Shell = lazy(() => import('./app/Shell'));
const Join = lazy(() => import('./pages/Join'));
const Drop = lazy(() => import('./pages/Drop'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Install = lazy(() => import('./pages/Install'));
const Owner = lazy(() => import('./pages/Owner'));

// Installed apps skip the marketing page. They use hash URLs because they are
// served from a local folder.
const Router = embedded ? HashRouter : BrowserRouter;

watchTheme();
await startHop();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={embedded ? <Navigate to="/app" replace /> : <Landing />} />
          <Route path="/app/*" element={<Shell />} />
          <Route path="/join/:code" element={<Join />} />
          <Route path="/d/:code" element={<Drop />} />
          <Route path="/install" element={<Install />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/owner" element={<Owner />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Router>
  </StrictMode>,
);

if ('serviceWorker' in navigator && !embedded && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js');
