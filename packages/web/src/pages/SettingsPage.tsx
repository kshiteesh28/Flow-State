import { useState, useEffect } from 'react';
import { api } from '../services/api';
import { useTheme } from '../services/theme';

interface Config {
  theme?: string;
  notifications?: { triggers?: { dailyBrief?: boolean; preMeeting?: boolean; breakReminder?: boolean; reminderDue?: boolean }; dailyBriefTime?: string; preMeetingMinutes?: number; };
  proactive?: { 
    enabled?: boolean; wellnessEnabled?: boolean; breakEnabled?: boolean; checkinEnabled?: boolean; 
    motivationEnabled?: boolean; summaryEnabled?: boolean; workHoursStart?: string; workHoursEnd?: string; 
    morningKickoffTime?: string; wellnessIntervalMin?: number; breakReminderCooldownMin?: number;
    taskCheckinCooldownMin?: number; motivationIntervalMin?: number;
  };
  tracking?: { enabled?: boolean; focusBlockMaxMinutes?: number; };
  nudgeAppearance?: { position?: string; soundEnabled?: boolean; };
  voice?: { enabled?: boolean; alwaysOn?: boolean; wakeWord?: string; ttsEnabled?: boolean; };
  server?: { authToken?: string; };
}

export const SettingsPage = () => {
  const { setTheme } = useTheme();
  const [config, setConfig] = useState<Config>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<any>(null);
  const [nudgeTest, setNudgeTest] = useState({ category: 'wellness', message: '' });
  const [nudgeSending, setNudgeSending] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadConfig();
    loadVoiceStatus();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await api.get<Config>('/api/config');
      setConfig(data ?? {});
      if ((data as any)?.theme) setTheme((data as any).theme);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const loadVoiceStatus = async () => {
    try { setVoiceStatus(await api.get('/api/voice/status')); }
    catch { setVoiceStatus({ ready: false }); }
  };

  const patch = (path: string[], value: any) => {
    setConfig(prev => {
      const next: any = { ...prev };
      let cur = next;
      for (let i = 0; i < path.length - 1; i++) {
        cur[path[i]] = { ...(cur[path[i]] ?? {}) };
        cur = cur[path[i]];
      }
      cur[path[path.length - 1]] = value;
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch('/api/config', config);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) { alert('Failed to save settings'); }
    finally { setSaving(false); }
  };

  const handleTestNudge = async () => {
    setNudgeSending(true);
    try {
      await api.post('/api/test-nudge', { category: nudgeTest.category, ...(nudgeTest.message ? { message: nudgeTest.message } : {}) });
    } catch (e) { alert('Failed to send test nudge'); }
    finally { setNudgeSending(false); }
  };

  const handleExport = async () => {
    try {
      const data = await api.get('/api/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `secretary-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); URL.revokeObjectURL(url);
    } catch { alert('Export failed'); }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const payload = JSON.parse(ev.target?.result as string);
        const result: any = await api.post('/api/import', { payload, mode: importMode });
        if (result?.success === false && result?.conflicts?.length) {
          alert(`Import has ${result.conflicts.length} conflicts. Choose conflict_resolution in the request.`);
        } else { alert('Import successful! Reload the page to see changes.'); }
      } catch { alert('Import failed — invalid file format'); }
    };
    reader.readAsText(file);
  };

  if (loading) return <div style={{ padding: '2rem', color: 'var(--color-text-secondary)' }}>Loading settings…</div>;

  const cardStyle: React.CSSProperties = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: '1.5rem', marginBottom: '1.25rem' };
  const sectionTitle = (emoji: string, title: string) => (
    <h2 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <span>{emoji}</span>{title}
    </h2>
  );
  const toggle = (checked: boolean, onChange: (v: boolean) => void, label: string) => (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0', cursor: 'pointer' }}>
      <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>{label}</span>
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} style={{ width: '1.1rem', height: '1.1rem', accentColor: 'var(--color-accent)', cursor: 'pointer' }} />
    </label>
  );

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Settings</h1>
          <p className="text-sec mt-1 text-sm">Manage your Personal Secretary preferences</p>
        </div>
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save All'}
        </button>
      </div>

      {/* Theme */}
      <div style={cardStyle}>
        {sectionTitle('🎨', 'Appearance')}
        <div style={{ display: 'flex', gap: '1rem' }}>
          {(['apple', 'ocean'] as const).map(t => (
            <label key={t} style={{ flex: 1, cursor: 'pointer' }}>
              <div style={{ border: `2px solid ${(config as any)?.theme === t || (!config.theme && t === 'apple') ? 'var(--color-accent)' : 'var(--color-border)'}`, borderRadius: 'var(--radius-md)', padding: '1rem', textAlign: 'center', transition: 'all 0.2s' }}>
                <div style={{ width: '100%', height: '60px', borderRadius: '8px', marginBottom: '0.5rem', background: t === 'apple' ? 'linear-gradient(135deg, #f5f5f7 0%, #e8e8ed 100%)' : 'linear-gradient(135deg, #0a0f1e 0%, #111827 100%)', border: '1px solid rgba(0,0,0,0.1)' }} />
                <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>{t === 'apple' ? '☀️ Apple Light' : '🌊 Ocean Dark'}</span>
              </div>
              <input type="radio" name="theme" value={t} checked={(config as any)?.theme === t || (!config?.theme && t === 'apple')}
                onChange={() => { patch(['theme'], t); setTheme(t); }} style={{ display: 'none' }} />
            </label>
          ))}
        </div>
      </div>

      {/* Notifications */}
      <div style={cardStyle}>
        {sectionTitle('🔔', 'Notifications')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 2rem' }}>
          {toggle(!!config.notifications?.triggers?.dailyBrief, v => patch(['notifications', 'triggers', 'dailyBrief'], v), 'Daily Briefing')}
          {toggle(!!config.notifications?.triggers?.preMeeting, v => patch(['notifications', 'triggers', 'preMeeting'], v), 'Pre-Meeting Alerts')}
          {toggle(!!config.notifications?.triggers?.breakReminder, v => patch(['notifications', 'triggers', 'breakReminder'], v), 'Break Reminders')}
          {toggle(!!config.notifications?.triggers?.reminderDue, v => patch(['notifications', 'triggers', 'reminderDue'], v), 'Reminder Notifications')}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
          <div>
            <label className="mb-1" style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Daily Brief Time</label>
            <input type="time" value={config.notifications?.dailyBriefTime ?? '08:00'} onChange={e => patch(['notifications', 'dailyBriefTime'], e.target.value)} style={{ width: '100%' }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Pre-Meeting Minutes</label>
            <input type="number" min={1} max={60} value={config.notifications?.preMeetingMinutes ?? 10} onChange={e => patch(['notifications', 'preMeetingMinutes'], +e.target.value)} />
          </div>
        </div>
      </div>

      {/* Proactive */}
      <div style={cardStyle}>
        {sectionTitle('🤖', 'Proactive Assistant')}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', padding: '0.75rem 1rem', background: 'var(--color-bg)', borderRadius: 'var(--radius-md)' }}>
          <span style={{ fontWeight: 600 }}>Enable Proactive Assistant</span>
          <input type="checkbox" checked={!!config.proactive?.enabled} onChange={e => patch(['proactive', 'enabled'], e.target.checked)} style={{ width: '1.2rem', height: '1.2rem', accentColor: 'var(--color-accent)', cursor: 'pointer' }} />
        </div>
        <div style={{ opacity: config.proactive?.enabled ? 1 : 0.4, pointerEvents: config.proactive?.enabled ? 'auto' : 'none' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem 2rem' }}>
            <div>
              {toggle(!!config.proactive?.wellnessEnabled, v => patch(['proactive', 'wellnessEnabled'], v), 'Wellness Nudges')}
              {config.proactive?.wellnessEnabled && (
                <div style={{ paddingLeft: '2rem', marginTop: '-0.4rem', marginBottom: '0.8rem' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)', marginRight: '0.5rem' }}>Repeat every (min)</label>
                  <input type="number" min={15} max={480} value={config.proactive?.wellnessIntervalMin ?? 90} onChange={e => patch(['proactive', 'wellnessIntervalMin'], +e.target.value)} style={{ width: '70px', padding: '0.2rem 0.4rem' }} />
                </div>
              )}
            </div>
            <div>
              {toggle(!!config.proactive?.breakEnabled, v => patch(['proactive', 'breakEnabled'], v), 'Break Reminders')}
              {config.proactive?.breakEnabled && (
                <div style={{ paddingLeft: '2rem', marginTop: '-0.4rem', marginBottom: '0.8rem' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)', marginRight: '0.5rem' }}>Repeat every (min)</label>
                  <input type="number" min={15} max={480} value={config.proactive?.breakReminderCooldownMin ?? 60} onChange={e => patch(['proactive', 'breakReminderCooldownMin'], +e.target.value)} style={{ width: '70px', padding: '0.2rem 0.4rem' }} />
                </div>
              )}
            </div>
            <div>
              {toggle(!!config.proactive?.checkinEnabled, v => patch(['proactive', 'checkinEnabled'], v), 'Task Check-ins')}
              {config.proactive?.checkinEnabled && (
                <div style={{ paddingLeft: '2rem', marginTop: '-0.4rem', marginBottom: '0.8rem' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)', marginRight: '0.5rem' }}>Repeat every (min)</label>
                  <input type="number" min={15} max={480} value={config.proactive?.taskCheckinCooldownMin ?? 180} onChange={e => patch(['proactive', 'taskCheckinCooldownMin'], +e.target.value)} style={{ width: '70px', padding: '0.2rem 0.4rem' }} />
                </div>
              )}
            </div>
            <div>
              {toggle(!!config.proactive?.motivationEnabled, v => patch(['proactive', 'motivationEnabled'], v), 'Motivation Messages')}
              {config.proactive?.motivationEnabled && (
                <div style={{ paddingLeft: '2rem', marginTop: '-0.4rem', marginBottom: '0.8rem' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)', marginRight: '0.5rem' }}>Repeat every (min)</label>
                  <input type="number" min={15} max={480} value={config.proactive?.motivationIntervalMin ?? 120} onChange={e => patch(['proactive', 'motivationIntervalMin'], +e.target.value)} style={{ width: '70px', padding: '0.2rem 0.4rem' }} />
                </div>
              )}
            </div>
            {toggle(!!config.proactive?.summaryEnabled, v => patch(['proactive', 'summaryEnabled'], v), 'Daily Summaries')}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
            {[['workHoursStart', 'Work Start'], ['workHoursEnd', 'Work End'], ['morningKickoffTime', 'Morning Kickoff']].map(([field, label]) => (
              <div key={field}>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>{label}</label>
                <input type="time" value={(config.proactive as any)?.[field] ?? ''} onChange={e => patch(['proactive', field], e.target.value)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Schedule */}
      <div style={cardStyle}>
        {sectionTitle('📅', 'Schedule Preferences')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
          {[['scheduleDayStart', 'Day Start'], ['scheduleDayEnd', 'Day End'], ['scheduleLunchStartTime', 'Lunch'], ['scheduleDinnerStartTime', 'Dinner'], ['scheduleBufferBeforeMeetingMin', 'Buffer Before (min)', 'number'], ['scheduleBufferAfterMeetingMin', 'Buffer After (min)', 'number']].map(([field, label, type]) => (
            <div key={field as string}>
              <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>{label as string}</label>
              <input type={type as string ?? 'time'} value={(config as any)?.[field as string] ?? ''} onChange={e => patch([field as string], type === 'number' ? +e.target.value : e.target.value)} />
            </div>
          ))}
        </div>
      </div>

      {/* Voice */}
      <div style={cardStyle}>
        {sectionTitle('🎙️', 'Voice Settings')}
        <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          {toggle(!!config.voice?.enabled, v => patch(['voice', 'enabled'], v), 'Enable Voice')}
          {toggle(!!config.voice?.alwaysOn, v => patch(['voice', 'alwaysOn'], v), 'Always On')}
          {toggle(!!config.voice?.ttsEnabled, v => patch(['voice', 'ttsEnabled'], v), 'Text-to-Speech')}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.75rem', alignItems: 'end', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Wake Word</label>
            <input type="text" value={config.voice?.wakeWord ?? 'Secretary'} onChange={e => patch(['voice', 'wakeWord'], e.target.value)} placeholder="e.g. Secretary" />
          </div>
          <button className="btn-secondary" onClick={loadVoiceStatus}>Check Status</button>
        </div>
        {voiceStatus && (
          <div style={{ padding: '0.75rem 1rem', background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
            Voice: <strong style={{ color: voiceStatus.ready ? 'var(--color-green)' : 'var(--color-red)' }}>{voiceStatus.ready ? '✓ Ready' : '✗ Not Ready'}</strong>
            {voiceStatus.binaryPath && <span style={{ color: 'var(--color-text-tertiary)', marginLeft: '0.5rem' }}>({voiceStatus.binaryPath})</span>}
          </div>
        )}
      </div>

      {/* Nudge Appearance */}
      <div style={cardStyle}>
        {sectionTitle('💬', 'Nudge Appearance')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '1rem', alignItems: 'center' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Toast Position</label>
            <select value={config.nudgeAppearance?.position ?? 'bottom-right'} onChange={e => patch(['nudgeAppearance', 'position'], e.target.value)}>
              <option value="bottom-right">Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="top-right">Top Right</option>
              <option value="top-left">Top Left</option>
            </select>
          </div>
          {toggle(!!config.nudgeAppearance?.soundEnabled, v => patch(['nudgeAppearance', 'soundEnabled'], v), 'Sound Effects')}
        </div>
      </div>

      {/* Test Nudge */}
      <div style={cardStyle}>
        {sectionTitle('🧪', 'Test Nudge')}
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>Fire a test nudge to verify your notification setup is working.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.75rem', alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Category</label>
            <select value={nudgeTest.category} onChange={e => setNudgeTest(p => ({ ...p, category: e.target.value }))}>
              <option value="wellness">🌿 Wellness</option>
              <option value="break">☕ Break</option>
              <option value="checkin">✅ Check-in</option>
              <option value="motivation">⚡ Motivation</option>
              <option value="summary">📊 Summary</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Custom Message (optional)</label>
            <input type="text" value={nudgeTest.message} onChange={e => setNudgeTest(p => ({ ...p, message: e.target.value }))} placeholder="Leave blank to use default" />
          </div>
          <button className="btn-secondary" onClick={handleTestNudge} disabled={nudgeSending}>
            {nudgeSending ? 'Sending…' : '▶ Fire Nudge'}
          </button>
        </div>
      </div>

      {/* Activity Tracking */}
      <div style={cardStyle}>
        {sectionTitle('📊', 'Activity Tracking')}
        {toggle(!!config.tracking?.enabled, v => patch(['tracking', 'enabled'], v), 'Enable Usage Tracking (Windows)')}
        <div style={{ marginTop: '0.75rem' }}>
          <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.4rem', color: 'var(--color-text-secondary)' }}>Focus Block Max (minutes, triggers break suggestion)</label>
          <input type="number" min={15} max={480} value={config.tracking?.focusBlockMaxMinutes ?? 90} onChange={e => patch(['tracking', 'focusBlockMaxMinutes'], +e.target.value)} style={{ maxWidth: '200px' }} />
        </div>
      </div>

      {/* Data */}
      <div style={cardStyle}>
        {sectionTitle('📦', 'Data Export & Import')}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          <button className="btn-secondary" onClick={handleExport} style={{ flex: 1 }}>📥 Export All Data</button>
        </div>
        <div>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '0.75rem' }}>Import from a previously exported file:</p>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '0.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.875rem' }}>
              <input type="radio" name="importMode" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} style={{ accentColor: 'var(--color-accent)' }} /> Merge
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.875rem' }}>
              <input type="radio" name="importMode" checked={importMode === 'replace'} onChange={() => setImportMode('replace')} style={{ accentColor: 'var(--color-accent)' }} /> Replace All
            </label>
          </div>
          <input type="file" accept=".json" onChange={handleImport} />
        </div>
      </div>

      {/* Save button fixed bottom */}
      <div style={{ position: 'sticky', bottom: '1.5rem', paddingTop: '1rem' }}>
        <button className="btn-primary w-full" style={{ padding: '0.85rem', fontSize: '1rem', boxShadow: '0 8px 24px rgba(0, 113, 227, 0.3)' }} onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : saved ? '✓ Settings Saved!' : '💾 Save All Preferences'}
        </button>
      </div>
    </div>
  );
};

export default SettingsPage;
