import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import { bootstrap, getAuthToken, api } from './services/api';
import { useEventStream } from './services/sse';
import { useTheme } from './services/theme';
import { requestNotificationPermission, showProactiveNotification, bringToFront } from './services/popups';

import BriefPage from './pages/BriefPage';
import TasksPage from './pages/TasksPage';
import { CalendarPage } from './pages/CalendarPage';
import { RemindersPage } from './pages/RemindersPage';
import { NotesPage } from './pages/NotesPage';
import DowntimePage from './pages/DowntimePage';
import { SettingsPage } from './pages/SettingsPage';

import ChatPanel from './components/ChatPanel';
import NotificationToast from './components/NotificationToast';
import BackgroundVoiceIndicator from './components/BackgroundVoiceIndicator';

function Nav() {
  const loc = useLocation();
  const isActive = (path: string) => loc.pathname === path ? 'nav-link active' : 'nav-link';
  return (
    <nav className="nav">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Link className={isActive('/')} to="/">Brief</Link>
      <Link className={isActive('/calendar')} to="/calendar">Calendar</Link>
      <Link className={isActive('/tasks')} to="/tasks">Tasks</Link>
      <Link className={isActive('/reminders')} to="/reminders">Reminders</Link>
      <Link className={isActive('/notes')} to="/notes">Notes</Link>
      <Link className={isActive('/downtime')} to="/downtime">Downtime</Link>
      <Link className={isActive('/settings')} to="/settings">Settings</Link>
    </nav>
  );
}

function AppContent() {
  const { setTheme } = useTheme();
  const navigate = useNavigate();
  const [chatOpen, setChatOpen] = useState(false);
  const [nudgeBadge, setNudgeBadge] = useState(0);
  const [nudgeConfig, setNudgeConfig] = useState<any>({});
  const [bgVoiceListening] = useState(false); // Set true when alwaysOn is enabled

  // Load config for nudge appearance
  useEffect(() => {
    api.get<any>('/api/config').then(cfg => {
      if (cfg?.nudgeAppearance) setNudgeConfig(cfg.nudgeAppearance);
      if (cfg?.theme) setTheme(cfg.theme);
    }).catch(() => {});
  }, []);

  // SSE handlers
  useEventStream((type, payload: any) => {
    if (type === 'config.changed') {
      api.get<any>('/api/config').then(cfg => {
        if (cfg?.theme) setTheme(cfg.theme);
        if (cfg?.nudgeAppearance) setNudgeConfig(cfg.nudgeAppearance);
      }).catch(() => {});
    }
    if (type === 'secretary.nudge' && !chatOpen) {
      setNudgeBadge(n => n + 1);
    }
    if (type === 'brief.ready') {
      requestNotificationPermission().then(perm => {
        if (perm === 'granted') { showProactiveNotification('📋 Daily Brief Ready', `Your brief for ${payload.date} is ready!`); bringToFront(); }
      });
    }
    if (type === 'meeting.approaching') {
      requestNotificationPermission().then(perm => {
        const mins = Math.round(payload.startsInMs / 60000);
        if (perm === 'granted') showProactiveNotification(`📅 ${payload.title}`, `Starts in ${mins} minute${mins !== 1 ? 's' : ''}`);
      });
    }
  });

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === 'k') { e.preventDefault(); setChatOpen(v => !v); }
      if (mod && e.key === 'n') { e.preventDefault(); navigate('/tasks', { state: { openCreate: true } }); }
      if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault(); setChatOpen(true);
      }
      if (e.key === 'Escape') setChatOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [navigate]);

  // Listen for chat-command events from toasts
  useEffect(() => {
    const handler = (_e: CustomEvent) => { setChatOpen(true); };
    window.addEventListener('chat-command', handler as EventListener);
    return () => window.removeEventListener('chat-command', handler as EventListener);
  }, []);

  return (
    <>
      <Nav />
      <main id="main-content" className="main-content" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<BriefPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/reminders" element={<RemindersPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/downtime" element={<DowntimePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>

      {/* Chat FAB */}
      <button className="chat-fab" onClick={() => { setChatOpen(v => !v); setNudgeBadge(0); }} aria-label="Open chat">
        {chatOpen ? '✕' : '💬'}
        {nudgeBadge > 0 && !chatOpen && <span className="chat-fab-badge">{nudgeBadge > 9 ? '9+' : nudgeBadge}</span>}
      </button>

      {/* Chat Panel */}
      {chatOpen && <ChatPanel />}

      {/* Background voice indicator */}
      <BackgroundVoiceIndicator isListening={bgVoiceListening} />

      {/* Notification toasts */}
      <NotificationToast
        position={nudgeConfig.position ?? 'bottom-right'}
        soundEnabled={nudgeConfig.soundEnabled ?? false}
        customSoundUrl={nudgeConfig.customSoundDataUrl}
      />
    </>
  );
}

export default function App() {
  const [auth, setAuth] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    bootstrap().then(() => {
      if (getAuthToken()) setAuth(true);
      else setError('Could not get auth token. Is the server running on port 3000?');
    }).catch(err => setError(err.message));
  }, []);

  if (error) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', flexDirection: 'column', gap: '1rem', padding: '2rem' }}>
      <div style={{ fontSize: '3rem' }}>⚠️</div>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Connection Error</h1>
      <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', maxWidth: '400px' }}>{error}</p>
      <button className="btn-secondary" onClick={() => window.location.reload()}>Retry</button>
    </div>
  );

  if (!auth) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ fontSize: '2rem' }}>⏳</div>
      <p style={{ color: 'var(--color-text-secondary)' }}>Connecting to Personal Secretary…</p>
    </div>
  );

  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
