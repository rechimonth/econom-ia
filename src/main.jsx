import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import LandingPage from './components/landing/LandingPage.jsx';
import { getSupabaseClient } from './services/supabase/client';
import './index.css';

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
      <div className="text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400" />
        <p className="mt-4 text-sm">Verificando tu sesión…</p>
      </div>
    </div>
  );
}

function Root() {
  const [route, setRoute] = useState(window.location.hash);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let mounted = true;
    let authSubscription = null;

    const handleHashChange = () => setRoute(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);

    try {
      const supabase = getSupabaseClient();
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setAuthReady(true);

        if (nextSession && window.location.hash !== '#app') {
          window.location.hash = 'app';
        } else if (!nextSession && window.location.hash === '#app') {
          window.location.hash = '';
        }
      });
      authSubscription = data.subscription;

      supabase.auth.getSession()
        .then(({ data: sessionData, error }) => {
          if (!mounted) return;
          if (error) throw error;
          setSession(sessionData.session);
          setAuthReady(true);
          if (sessionData.session && window.location.hash !== '#app') {
            window.location.hash = 'app';
          }
        })
        .catch((error) => {
          console.error('[auth] Initial session check failed:', error);
          if (mounted) {
            setAuthError('No pudimos verificar tu sesión. Revisá la configuración de autenticación e intentá nuevamente.');
            setAuthReady(true);
          }
        });
    } catch (error) {
      console.error('[auth] Supabase authentication is not configured:', error);
      setAuthError('La autenticación todavía no está configurada en este entorno.');
      setAuthReady(true);
    }

    return () => {
      mounted = false;
      window.removeEventListener('hashchange', handleHashChange);
      authSubscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!route || route === '#app') window.scrollTo(0, 0);
  }, [route]);

  if (!authReady) return <LoadingScreen />;
  if (authError) return <LandingPage authError={authError} />;
  if (route === '#app' && session) return <App />;
  return <LandingPage />;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
