import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Brief } from '@secretary/shared';
import { useEventStream } from '../services/sse';

const BLOCK_COLORS: Record<string, string> = {
  meeting: 'var(--color-blue)',
  task:    'var(--color-accent)',
  buffer:  'var(--color-border-strong)',
  lunch:   'var(--color-orange)',
  dinner:  'var(--color-orange)',
  break:   'var(--color-green)',
  flex:    'var(--color-text-tertiary)',
};

export default function BriefPage() {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const today = new Date().toISOString().split('T')[0];

  const fetchBrief = async () => {
    setLoading(true); setError('');
    try { setBrief(await api.get<Brief>(`/api/brief/${today}`)); }
    catch (e: any) { setError('Failed to load brief. Is the server running?'); console.error(e); }
    finally { setLoading(false); }
  };

  const generateSchedule = async () => {
    setGenerating(true);
    try { await api.post('/api/schedule/generate', { date: today }); await fetchBrief(); }
    catch { alert('Schedule generation failed.'); }
    finally { setGenerating(false); }
  };

  useEffect(() => { fetchBrief(); }, []);

  useEventStream((type: string, payload: any) => {
    if (type === 'brief.ready' && payload?.date === today) fetchBrief();
    if (type === 'data.changed') fetchBrief();
  });

  const [showTriage, setShowTriage] = useState(false);
  const [triageData, setTriageData] = useState({ goalAchieved: false, carryOver: true, blockDeepWork: true });

  const updateExternalStatus = (status: string | null) => {
    document.title = status ? `⚡ ${status} - Secretary` : 'Personal Secretary';
    window.dispatchEvent(new CustomEvent('toggle-silence', { detail: !!status }));
  };

  if (loading && !brief) return (
    <div style={{ padding: '3rem', margin: '0 auto' }}>
      <div className="skeleton" style={{ height: '2rem', width: '300px', marginBottom: '2rem' }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {[1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: '120px', borderRadius: 'var(--radius-lg)' }} />)}
      </div>
    </div>
  );

  if (error) return (
    <div style={{ padding: '3rem', textAlign: 'center' }}>
      <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>⚠️</div>
      <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>{error}</p>
      <button className="btn-secondary" onClick={fetchBrief}>Retry</button>
    </div>
  );

  if (!brief) return null;

  const todoTasks  = (brief.tasks ?? []).filter(t => t.status === 'todo' || t.status === 'in_progress');
  const overdue    = brief.overdue_tasks ?? [];
  const events     = brief.events ?? [];
  const reminders  = brief.reminders ?? [];
  const blocks     = brief.schedule?.blocks ?? [];
  const overflow   = brief.schedule?.overflow ?? [];

  const fmt = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fmtDate = (ts: number) => new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

  const now = Date.now();
  const startOfHourD = new Date();
  startOfHourD.setMinutes(0, 0, 0);
  const startOfHour = startOfHourD.getTime();

  const filteredBlocks = blocks.filter(b => b.end_ts > now || b.start_ts >= startOfHour);
  const filteredEvents = events.filter(e => (e.all_day) || e.end_ts > now || e.start_ts >= startOfHour);

  const handleTaskAction = async (id: string, action: 'start' | 'complete' | 'progress', value?: number) => {
    try {
      if (action === 'complete') {
        await api.put(`/api/tasks/${id}`, { status: 'done', progress: 100 });
        updateExternalStatus(null);
        // Check for Triage trigger
        const remainingTasks = (brief?.tasks ?? []).filter(t => t.id !== id && t.status === 'todo');
        if (remainingTasks.length === 0) setShowTriage(true);
      } else if (action === 'start') {
        await api.patch(`/api/tasks/${id}/progress`, { progress: 5 });
        const task = (brief?.tasks ?? []).find(t => t.id === id);
        if (task) updateExternalStatus(task.title);
      } else if (action === 'progress' && value !== undefined) {
        await api.patch(`/api/tasks/${id}/progress`, { progress: value });
      }
      fetchBrief();
    } catch (e) { console.error('Task action failed', e); }
  };

  const handleMeetingFinished = async (id: string) => {
    try {
      await api.put(`/api/events/${id}`, { end_ts: Date.now() });
      fetchBrief();
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: 'Meeting finished early! Checking for downtime suggestions...' } }));
    } catch (e) { console.error('Meeting finish failed', e); }
  };

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Daily Brief</h1>
          <p className="text-sec mt-1">{new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
        </div>
        <div className="flex gap-3">
          <button className="btn-secondary" onClick={fetchBrief}>↻ Refresh</button>
          <button className="btn-primary" onClick={generateSchedule} disabled={generating}>
            {generating ? 'Generating…' : '⚡ Generate Schedule'}
          </button>
        </div>
      </div>

      {/* Stat chips */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
        {[
          { label: 'To Do', value: todoTasks.length, icon: '✅', color: 'var(--color-accent)' },
          { label: 'Events', value: events.length,    icon: '📅', color: 'var(--color-blue)' },
          { label: 'Reminders', value: reminders.filter(r => r.status === 'active').length, icon: '⏰', color: 'var(--color-orange)' },
          { label: 'Overdue', value: overdue.length,  icon: '⚠️', color: 'var(--color-red)' },
        ].map(s => (
          <div key={s.label} style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: '1.1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', boxShadow: 'var(--shadow-sm)' }}>
            <span style={{ fontSize: '1.75rem' }}>{s.icon}</span>
            <div>
              <div style={{ fontSize: '1.75rem', fontWeight: 700, lineHeight: 1, color: s.value > 0 ? s.color : 'var(--color-text-tertiary)' }}>{s.value}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', fontWeight: 500 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1.5rem' }}>
        {/* Left column */}
        <div className="flex flex-col gap-6">
          {/* Overdue */}
          {overdue.length > 0 && (
            <section style={{ background: 'rgba(255,59,48,0.07)', border: '1px solid var(--color-red)', borderRadius: 'var(--radius-lg)', padding: '1.25rem' }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--color-red)', marginBottom: '0.75rem' }}>⚠️ Overdue Tasks ({overdue.length})</h2>
              {overdue.slice(0, 5).map(t => (
                <div key={t.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid rgba(255,59,48,0.15)', fontSize: '0.875rem' }}>
                  <strong>{t.title}</strong>
                  {t.due_ts && <span style={{ color: 'var(--color-red)', fontSize: '0.78rem', marginLeft: '0.5rem' }}>({fmtDate(t.due_ts)})</span>}
                </div>
              ))}
            </section>
          )}

          {/* Today's schedule */}
          <section>
            <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>📅 Today's Schedule</h2>
            {filteredBlocks.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', border: '2px dashed var(--color-border)', borderRadius: 'var(--radius-lg)', color: 'var(--color-text-tertiary)', fontSize: '0.875rem' }}>
                No upcoming blocks today.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredBlocks.map((b, i) => {
                  const t = b.task_id ? (brief.tasks ?? []).find(x => x.id === b.task_id) : null;
                  const isDone = t?.status === 'done';
                  const isInProgress = !isDone && (t?.progress || 0) > 0;
                  
                  return (
                    <div key={i} 
                      className={isInProgress ? 'schedule-block-active' : ''}
                      style={{ 
                        display: 'flex', alignItems: 'stretch', gap: '0.75rem', padding: '0.75rem 1rem', 
                        background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', 
                        borderLeft: `4px solid ${BLOCK_COLORS[b.type] ?? 'var(--color-border)'}`, 
                        opacity: isDone ? 0.6 : 1,
                        transition: 'all 0.3s ease'
                      }}>
                      <div style={{ minWidth: '90px', fontSize: '0.78rem', color: 'var(--color-text-tertiary)', fontVariantNumeric: 'tabular-nums', paddingTop: '0.1rem' }}>
                        {fmt(b.start_ts)} – {fmt(b.end_ts)}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ textDecoration: isDone ? 'line-through' : 'none' }}>{b.title}</span>
                          {b.type === 'task' && b.task_id && (
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                              {isDone ? (
                                <span style={{ color: 'var(--color-green)', fontSize: '0.8rem' }}>✓ Done</span>
                              ) : isInProgress ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  <span style={{ color: 'var(--color-accent)', fontSize: '0.75rem', fontWeight: 700 }}>⚡ In Progress</span>
                                  <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', color: 'var(--color-green)' }} onClick={() => handleTaskAction(b.task_id!, 'complete')}>Done</button>
                                </div>
                              ) : (
                                <>
                                  <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem' }} onClick={() => handleTaskAction(b.task_id!, 'start')}>Start</button>
                                  <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', color: 'var(--color-green)' }} onClick={() => handleTaskAction(b.task_id!, 'complete')}>Done</button>
                                </>
                              )}
                            </div>
                          )}
                          {b.type === 'meeting' && b.event_id && (
                            <button className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', color: 'var(--color-accent)' }} onClick={() => handleMeetingFinished(b.event_id!)}>Finish Early</button>
                          )}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-tertiary)', textTransform: 'capitalize' }}>{b.type}{b.energy_band ? ` · ${b.energy_band} energy` : ''}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {overflow.length > 0 && (
              <div style={{ marginTop: '0.75rem', padding: '0.75rem 1rem', background: 'rgba(255,149,0,0.08)', border: '1px solid var(--color-orange)', borderRadius: 'var(--radius-md)', fontSize: '0.8rem' }}>
                ⚡ <strong>{overflow.length} task{overflow.length > 1 ? 's' : ''}</strong> overflowed: {overflow.map(o => o.action).join(', ')}
              </div>
            )}
          </section>

          {/* Tasks */}
          <section>
            <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>✅ Tasks To Do ({todoTasks.length})</h2>
            {todoTasks.length === 0 ? (
              <p style={{ color: 'var(--color-text-tertiary)', fontSize: '0.875rem' }}>🎉 All tasks complete!</p>
            ) : (
              <div className="flex flex-col gap-2">
                {todoTasks.slice(0, 8).map(t => {
                  const isInProgress = (t.progress || 0) > 0;
                  return (
                    <div key={t.id} 
                      className={isInProgress ? 'schedule-block-active' : ''}
                      style={{ 
                        display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem 0.9rem', 
                        background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', 
                        fontSize: '0.875rem', transition: 'all 0.3s ease' 
                      }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0, background: t.priority === 1 ? 'var(--color-red)' : t.priority === 2 ? 'var(--color-orange)' : 'var(--color-green)' }} />
                        <span style={{ flex: 1, fontWeight: 500 }}>{t.title}</span>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          {isInProgress ? (
                                <span style={{ color: 'var(--color-accent)', fontSize: '0.75rem', fontWeight: 700 }}>⚡ In Progress</span>
                          ) : (
                                <button className="btn-secondary" style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem' }} onClick={() => handleTaskAction(t.id, 'start')}>Start</button>
                          )}
                          <button className="btn-secondary" style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem', color: 'var(--color-green)' }} onClick={() => handleTaskAction(t.id, 'complete')}>Done</button>
                        </div>
                      </div>
                      {t.is_splittable && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <input type="range" min="0" max="100" value={t.progress ?? 0} onChange={e => handleTaskAction(t.id, 'progress', parseInt(e.target.value))} 
                            style={{ flex: 1, height: '4px', accentColor: 'var(--color-accent)' }} />
                          <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)', minWidth: '25px' }}>{t.progress ?? 0}%</span>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        {t.time_estimate && <span style={{ fontSize: '0.72rem', color: 'var(--color-text-tertiary)' }}>{t.time_estimate >= 60 ? `${t.time_estimate / 60}h` : `${t.time_estimate}m`}</span>}
                        {t.due_ts && new Date(t.due_ts).toDateString() === new Date().toDateString() && <span className="badge-orange" style={{ fontSize: '0.65rem' }}>due today</span>}
                      </div>
                    </div>
                  );
                })}
                {todoTasks.length > 8 && <p style={{ fontSize: '0.8rem', color: 'var(--color-text-tertiary)', paddingLeft: '0.25rem' }}>+{todoTasks.length - 8} more…</p>}
              </div>
            )}
          </section>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-6">
          {/* Events */}
          <section>
            <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>📅 Today's Meetings ({events.length})</h2>
            {filteredEvents.length === 0 ? (
              <p style={{ color: 'var(--color-text-tertiary)', fontSize: '0.875rem' }}>No upcoming meetings today.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredEvents.map(e => (
                  <div key={e.id} style={{ padding: '0.85rem 1rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', borderLeft: '4px solid var(--color-blue)' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{e.title}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                      {e.all_day ? 'All day' : `${fmt(e.start_ts)} – ${fmt(e.end_ts)}`}
                      {e.location && <span style={{ marginLeft: '0.5rem' }}>· 📍 {e.location}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Reminders */}
          {reminders.filter(r => r.status === 'active').length > 0 && (
            <section>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>⏰ Active Reminders</h2>
              <div className="flex flex-col gap-2">
                {reminders.filter(r => r.status === 'active').map(r => (
                  <div key={r.id} style={{ padding: '0.75rem 1rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', borderLeft: '4px solid var(--color-orange)' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{r.title}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>{new Date(r.trigger_ts).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* AI Sections from briefing service */}
          {(brief.sections ?? []).map(s => (
            <section key={s.id}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{s.title}</h2>
              <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: '1rem' }}>
                {s.content.map((c, i) => (
                  <div key={i} style={{ marginBottom: i < s.content.length - 1 ? '0.75rem' : 0 }}>
                    {c.title && <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>{c.title}</div>}
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{c.body}</div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      {showTriage && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '400px' }}>
            <h2 className="text-xl font-bold mb-4">Tomorrow's Triage</h2>
            <p className="text-sec mb-6">Great work today. Let's set the intent for tomorrow.</p>
            
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Achieved primary goal?</span>
                <button className={triageData.goalAchieved ? 'btn-primary' : 'btn-secondary'} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }} onClick={() => setTriageData(d => ({ ...d, goalAchieved: !d.goalAchieved }))}>
                  {triageData.goalAchieved ? 'Yes' : 'No'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Carry over unfinished tasks?</span>
                <button className={triageData.carryOver ? 'btn-primary' : 'btn-secondary'} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }} onClick={() => setTriageData(d => ({ ...d, carryOver: !d.carryOver }))}>
                  {triageData.carryOver ? 'Yes' : 'No'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Block first hour for Deep Work?</span>
                <button className={triageData.blockDeepWork ? 'btn-primary' : 'btn-secondary'} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }} onClick={() => setTriageData(d => ({ ...d, blockDeepWork: !d.blockDeepWork }))}>
                  {triageData.blockDeepWork ? 'Yes' : 'No'}
                </button>
              </div>
            </div>

            <div className="mt-8 flex gap-2">
              <button className="btn-primary w-full" onClick={() => { 
                setShowTriage(false);
                window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: 'Tomorrow\'s intent saved. Sign-off complete.' } }));
              }}>Complete Triage</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
