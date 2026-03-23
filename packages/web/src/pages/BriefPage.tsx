import { useEffect, useState } from 'react';
import {
  RefreshCw, Zap, AlertTriangle, Clock, Calendar, Bell,
  Play, CheckCircle2, Timer
} from 'lucide-react';

import { api } from '../services/api';
import type { Brief } from '@secretary/shared';
import { useEventStream } from '../services/sse';
import { BentoCard } from '../components/BentoCard';
import { ProgressRing } from '../components/ProgressRing';

/* ── Energy badge ──────────────────────────────────────────── */
function EnergyBadge({ level }: { level?: string }) {
  if (!level) return null;
  const map: Record<string, { cls: string; label: string }> = {
    high:   { cls: 'badge-energy badge-energy-high',   label: '⚡ High' },
    medium: { cls: 'badge-energy badge-energy-medium', label: '◎ Med'  },
    low:    { cls: 'badge-energy badge-energy-low',    label: '❄ Low'  },
  };
  const e = map[level] || map['medium'];
  return <span className={e.cls}>{e.label}</span>;
}

/* ── Greeting helper ────────────────────────────────────────── */
function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/* ── Time formatter ─────────────────────────────────────────── */
const fmt    = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDay = (ts: number) => new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

/* ── Block type color map ───────────────────────────────────── */
const BLOCK_COLORS: Record<string, string> = {
  meeting: 'var(--color-blue)',
  task:    'var(--color-accent)',
  buffer:  'var(--color-border-strong)',
  lunch:   'var(--color-orange)',
  dinner:  'var(--color-orange)',
  break:   'var(--color-green)',
  flex:    'var(--color-text-tertiary)',
};

/* ══════════════════════════════════════════════════════════════
   MAIN PAGE
══════════════════════════════════════════════════════════════ */
export default function BriefPage() {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [showTriage, setShowTriage] = useState(false);
  const [triageData, setTriageData] = useState({ goalAchieved: false, carryOver: true, blockDeepWork: true });

  const today = new Date().toISOString().split('T')[0];
  const now   = Date.now();

  const fetchBrief = async () => {
    setLoading(true); setError('');
    try { setBrief(await api.get<Brief>(`/api/brief/${today}`)); }
    catch (e: any) { setError('Failed to load brief. Is the server running?'); }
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

  const updateExternalStatus = (status: string | null) => {
    document.title = status ? `⚡ ${status} – Flow-State` : 'Flow-State';
    window.dispatchEvent(new CustomEvent('toggle-silence', { detail: !!status }));
  };

  const handleTaskAction = async (id: string, action: 'start' | 'complete' | 'progress', value?: number) => {
    try {
      if (action === 'complete') {
        await api.put(`/api/tasks/${id}`, { status: 'done', progress: 100 });
        updateExternalStatus(null);
        const remaining = (brief?.tasks ?? []).filter(t => t.id !== id && (t.status === 'todo' || t.status === 'in_progress'));
        if (remaining.length === 0) setShowTriage(true);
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
      await api.put(`/api/events/${id}`, { end_ts: now });
      fetchBrief();
      window.dispatchEvent(new CustomEvent('flowstate.success', { detail: { message: 'Meeting finished early! Checking for downtime suggestions…' } }));
    } catch (e) { console.error('Meeting finish failed', e); }
  };

  /* ── Derived data ─────────────────────────────────────────── */
  const activeTasks = (brief?.tasks ?? []).filter(t => t.status === 'todo' || t.status === 'in_progress');
  const doneTasks   = (brief?.tasks ?? []).filter(t => t.status === 'done' && t.progress !== undefined);
  const totalTasks  = activeTasks.length + doneTasks.length;
  const completedPct = totalTasks > 0 ? Math.round((doneTasks.length / totalTasks) * 100) : 0;

  const overdue   = brief?.overdue_tasks ?? [];
  const events    = (brief?.events ?? []).filter(e => e.all_day || e.end_ts > now || e.start_ts >= now);
  const reminders = (brief?.reminders ?? []).filter(r => r.status === 'active');
  const blocks = (brief?.schedule?.blocks ?? []).filter(b => {
    if (b.end_ts > now || b.start_ts >= now) return true;
    // If it's a task that isn't done yet, keep it so it's visible in the schedule list
    if (b.type === 'task' && b.task_id) {
      const t = (brief?.tasks ?? []).find(x => x.id === b.task_id);
      return t && t.status !== 'done';
    }
    return false;
  });

  /* ── Loading state ────────────────────────────────────────── */
  if (loading && !brief) return (
    <div className="bento-grid fade-in">
      <BentoCard colSpan={2} loading />
      <BentoCard loading />
      <BentoCard loading />
      <BentoCard colSpan={2} loading />
      <BentoCard colSpan={2} loading />
    </div>
  );

  /* ── Error state ──────────────────────────────────────────── */
  if (error) return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '1rem', textAlign: 'center' }}>
      <AlertTriangle size={48} color="var(--color-red)" />
      <p style={{ color: 'var(--color-text-secondary)' }}>{error}</p>
      <button className="btn-secondary" onClick={fetchBrief}>Retry</button>
    </div>
  );

  if (!brief) return null;

  /* ════════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════════ */
  return (
    <div className="fade-in">

      {/* ── Page header ─────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 4vw, 2rem)', fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
            {getGreeting()} 👋
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            {new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="btn-secondary" onClick={fetchBrief} style={{ gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem 0.9rem' }}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button className="btn-primary" onClick={generateSchedule} disabled={generating} style={{ gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem 1rem' }}>
            <Zap size={14} />
            {generating ? 'Generating…' : 'Generate Schedule'}
          </button>
        </div>
      </div>

      {/* ── Bento Grid ──────────────────────────────────────── */}
      <div className="bento-grid">

        {/* 1. Hero: Daily Progress ──── col-span-2 */}
        <BentoCard colSpan={2} padding="2rem">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '100%', gap: '1.5rem', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '160px' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-text-tertiary)', marginBottom: '0.5rem' }}>
                Daily Progress
              </div>
              <div style={{ fontSize: 'clamp(1.8rem, 5vw, 2.5rem)', fontWeight: 900, letterSpacing: '-0.04em', color: 'var(--color-text-primary)', lineHeight: 1 }}>
                {doneTasks.length}
                <span style={{ fontSize: '1rem', fontWeight: 500, color: 'var(--color-text-tertiary)', marginLeft: '4px' }}>/ {totalTasks} done</span>
              </div>
              <div style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <StatChip icon={<CheckCircle2 size={13} />} label={`${activeTasks.length} active`} color="var(--color-accent)" />
                {overdue.length > 0 && <StatChip icon={<AlertTriangle size={13} />} label={`${overdue.length} overdue`} color="var(--color-red)" />}
                {events.length > 0 && <StatChip icon={<Calendar size={13} />} label={`${events.length} event${events.length !== 1 ? 's' : ''}`} color="var(--color-blue)" />}
                {reminders.length > 0 && <StatChip icon={<Bell size={13} />} label={`${reminders.length} reminder${reminders.length !== 1 ? 's' : ''}`} color="var(--color-orange)" />}
              </div>
            </div>
            <ProgressRing
              value={completedPct}
              completed={doneTasks.length}
              total={totalTasks}
              size={110}
              strokeWidth={9}
            />
          </div>
        </BentoCard>

        {/* 2. Overdue ──── if any */}
        {overdue.length > 0 && (
          <BentoCard colSpan={2} padding="1.25rem" style={{ borderColor: 'color-mix(in srgb, var(--color-red) 30%, var(--glass-border))' }}>
            <SectionHeader icon={<AlertTriangle size={15} color="var(--color-red)" />} label={`Overdue (${overdue.length})`} color="var(--color-red)" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {overdue.slice(0, 4).map(t => (
                <div key={t.id} style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0', borderBottom: '1px solid var(--color-border)' }}>
                  <AlertTriangle size={12} color="var(--color-red)" style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1, fontWeight: 500 }}>{t.title}</span>
                  {t.due_ts && <span style={{ color: 'var(--color-red)', fontSize: '0.75rem' }}>{fmtDay(t.due_ts)}</span>}
                </div>
              ))}
            </div>
          </BentoCard>
        )}

        {/* 3. Today's Schedule ──── col-span-2 row-span-2 */}
        <BentoCard colSpan={2} rowSpan={2} padding="1.5rem">
          <SectionHeader icon={<Clock size={15} />} label="Today's Schedule" />
          {blocks.length === 0 ? (
            <EmptyState message="No upcoming blocks. Generate a schedule!" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {blocks.map((b, i) => {
                const task = b.task_id ? (brief.tasks ?? []).find(x => x.id === b.task_id) : null;
                const isDone = task?.status === 'done';
                const isInProgress = !isDone && (task?.progress || 0) > 0;

                return (
                  <div
                    key={i}
                    className={isInProgress ? 'schedule-block-active' : ''}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.85rem',
                      background: 'var(--color-surface)',
                      borderRadius: 'var(--radius-md)',
                      borderLeft: `3px solid ${BLOCK_COLORS[b.type] ?? 'var(--color-border)'}`,
                      opacity: isDone ? 0.5 : 1,
                      transition: 'all 0.25s ease',
                      fontSize: '0.85rem',
                    }}
                  >
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-text-tertiary)', minWidth: '88px', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt(b.start_ts)}–{fmt(b.end_ts)}
                    </span>
                    <span style={{ flex: 1, fontWeight: 600, textDecoration: isDone ? 'line-through' : 'none' }}>{b.title}</span>
                    {b.energy_band && <EnergyBadge level={b.energy_band} />}
                    {b.type === 'task' && b.task_id && !isDone && (
                      <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                        {isInProgress ? (
                          <>
                            <span style={{ color: 'var(--color-accent)', fontSize: '0.7rem', fontWeight: 700 }}>⚡ Active</span>
                            <ActionBtn onClick={() => handleTaskAction(b.task_id!, 'complete')} color="var(--color-green)" label="Done">
                              <CheckCircle2 size={12} />
                            </ActionBtn>
                          </>
                        ) : (
                          <>
                            <ActionBtn onClick={() => handleTaskAction(b.task_id!, 'start')} label="Start">
                              <Play size={12} />
                            </ActionBtn>
                            <ActionBtn onClick={() => handleTaskAction(b.task_id!, 'complete')} color="var(--color-green)" label="Done">
                              <CheckCircle2 size={12} />
                            </ActionBtn>
                          </>
                        )}
                      </div>
                    )}
                    {b.type === 'meeting' && b.event_id && (
                      <ActionBtn onClick={() => handleMeetingFinished(b.event_id!)} color="var(--color-orange)" label="Done early">
                        <Timer size={12} />
                      </ActionBtn>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {(brief.schedule?.overflow ?? []).length > 0 && (
            <div style={{ marginTop: '0.75rem', padding: '0.65rem 0.85rem', background: 'color-mix(in srgb, var(--color-orange) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--color-orange) 25%, transparent)', borderRadius: 'var(--radius-md)', fontSize: '0.8rem', color: 'var(--color-orange)' }}>
              <Zap size={12} style={{ display: 'inline', marginRight: '4px' }} />
              <strong>{brief.schedule!.overflow.length} task{brief.schedule!.overflow.length > 1 ? 's' : ''}</strong> overflowed to tomorrow
            </div>
          )}
        </BentoCard>

        {/* 4. Tasks To Do ──── col-span-2 */}
        <BentoCard colSpan={2} padding="1.5rem">
          <SectionHeader icon={<CheckCircle2 size={15} />} label={`Tasks (${activeTasks.length})`} />
          {activeTasks.length === 0 ? (
            <EmptyState message="🎉 All tasks complete for today!" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {activeTasks.slice(0, 6).map(t => {
                const isInProgress = t.status === 'in_progress' || (t.progress || 0) > 0;
                return (
                  <div
                    key={t.id}
                    className={isInProgress ? 'glass-card task-in-progress' : ''}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.6rem 0.75rem',
                      background: isInProgress ? 'transparent' : 'var(--color-surface)',
                      borderRadius: 'var(--radius-md)',
                      border: `1px solid ${isInProgress ? 'color-mix(in srgb, var(--color-accent) 25%, var(--color-border))' : 'var(--color-border)'}`,
                      fontSize: '0.85rem',
                    }}
                  >
                    {/* Priority dot */}
                    <div style={{ width: '7px', height: '7px', borderRadius: '50%', flexShrink: 0, background: t.priority === 1 ? 'var(--color-red)' : t.priority === 2 ? 'var(--color-orange)' : 'var(--color-green)' }} />
                    <span style={{ flex: 1, fontWeight: 500, fontSize: '0.85rem' }}>{t.title}</span>
                    {t.time_estimate && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-tertiary)' }}>
                        {t.time_estimate >= 60 ? `${t.time_estimate / 60}h` : `${t.time_estimate}m`}
                      </span>
                    )}
                    <EnergyBadge level={t.energy_level} />
                    {isInProgress ? (
                      <>
                        <span style={{ color: 'var(--color-accent)', fontSize: '0.7rem', fontWeight: 700 }}>⚡</span>
                        <ActionBtn onClick={() => handleTaskAction(t.id, 'complete')} color="var(--color-green)" label="Done">
                          <CheckCircle2 size={12} />
                        </ActionBtn>
                      </>
                    ) : (
                      <>
                        <ActionBtn onClick={() => handleTaskAction(t.id, 'start')} label="Start">
                          <Play size={12} />
                        </ActionBtn>
                        <ActionBtn onClick={() => handleTaskAction(t.id, 'complete')} color="var(--color-green)" label="Done">
                          <CheckCircle2 size={12} />
                        </ActionBtn>
                      </>
                    )}
                  </div>
                );
              })}
              {activeTasks.length > 6 && (
                <div style={{ textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-tertiary)', paddingTop: '0.25rem' }}>
                  +{activeTasks.length - 6} more in Tasks
                </div>
              )}
            </div>
          )}
        </BentoCard>

        {/* 5. Events ──── col-span-1 */}
        <BentoCard colSpan={1} padding="1.25rem">
          <SectionHeader icon={<Calendar size={15} color="var(--color-blue)" />} label={`Events (${events.length})`} />
          {events.length === 0 ? (
            <EmptyState message="No upcoming meetings." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {events.slice(0, 4).map(e => (
                <div key={e.id} style={{ padding: '0.6rem 0.75rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--color-blue)', fontSize: '0.82rem' }}>
                  <div style={{ fontWeight: 600 }}>{e.title}</div>
                  <div style={{ color: 'var(--color-text-tertiary)', fontSize: '0.72rem', marginTop: '2px' }}>
                    {e.all_day ? 'All day' : `${fmt(e.start_ts)} – ${fmt(e.end_ts)}`}
                    {e.location && ` · ${e.location}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </BentoCard>

        {/* 6. Reminders ──── col-span-1 (only if any) */}
        {reminders.length > 0 && (
          <BentoCard colSpan={1} padding="1.25rem">
            <SectionHeader icon={<Bell size={15} color="var(--color-orange)" />} label={`Reminders (${reminders.length})`} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {reminders.slice(0, 4).map(r => (
                <div key={r.id} style={{ padding: '0.6rem 0.75rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--color-orange)', fontSize: '0.82rem' }}>
                  <div style={{ fontWeight: 600 }}>{r.title}</div>
                  <div style={{ color: 'var(--color-text-tertiary)', fontSize: '0.72rem', marginTop: '2px' }}>
                    {new Date(r.trigger_ts).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </BentoCard>
        )}

        {/* 7. AI sections */}
        {(brief?.sections ?? []).map(s => (
          <BentoCard key={s.id} colSpan={2} padding="1.25rem">
            <SectionHeader icon={<Zap size={15} color="var(--color-purple)" />} label={s.title} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
              {s.content.map((c, i) => (
                <div key={i} style={{ fontSize: '0.83rem', color: 'var(--color-text-secondary)', lineHeight: 1.55, paddingBottom: i < s.content.length - 1 ? '0.5rem' : 0, borderBottom: i < s.content.length - 1 ? '1px solid var(--color-border)' : 'none' }}>
                  {c.title && <strong style={{ display: 'block', marginBottom: '3px', color: 'var(--color-text-primary)' }}>{c.title}</strong>}
                  {c.body}
                </div>
              ))}
            </div>
          </BentoCard>
        ))}
      </div>

      {/* ── Triage modal ────────────────────────────────────── */}
      {showTriage && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '400px' }}>
            <h2 className="text-xl font-bold mb-4">Tomorrow's Triage</h2>
            <p className="text-sec mb-6">Great work today. Let's set the intent for tomorrow.</p>
            <div className="flex flex-col gap-5">
              {[
                { key: 'goalAchieved', label: 'Achieved primary goal?' },
                { key: 'carryOver',    label: 'Carry over unfinished tasks?' },
                { key: 'blockDeepWork', label: 'Block first hour for Deep Work?' },
              ].map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-sm font-medium">{label}</span>
                  <button
                    className={(triageData as any)[key] ? 'btn-primary' : 'btn-secondary'}
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', minHeight: '36px' }}
                    onClick={() => setTriageData(d => ({ ...d, [key]: !(d as any)[key] }))}
                  >
                    {(triageData as any)[key] ? 'Yes' : 'No'}
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-8 flex gap-2">
              <button className="btn-primary w-full" onClick={() => {
                setShowTriage(false);
                window.dispatchEvent(new CustomEvent('flowstate.success', { detail: { message: "Tomorrow's intent saved. Sign-off complete." } }));
              }}>
                <CheckCircle2 size={16} /> Complete Triage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Small helper components ─────────────────────────────── */

function SectionHeader({ icon, label, color = 'var(--color-text-secondary)' }: { icon: React.ReactNode; label: string; color?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      {icon}
      <span style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color }}>
        {label}
      </span>
    </div>
  );
}

function StatChip({ icon, label, color }: { icon: React.ReactNode; label: string; color: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600, color, background: `color-mix(in srgb, ${color} 10%, transparent)`, padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-pill)', border: `1px solid color-mix(in srgb, ${color} 20%, transparent)` }}>
      {icon}
      {label}
    </span>
  );
}

function ActionBtn({ onClick, label, color = 'var(--color-text-secondary)', children }: { onClick: () => void; label: string; color?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '3px',
        padding: '0.3rem 0.55rem',
        minHeight: '28px',
        minWidth: '28px',
        background: `color-mix(in srgb, ${color} 10%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 20%, transparent)`,
        borderRadius: 'var(--radius-sm)',
        color,
        fontSize: '0.72rem',
        fontWeight: 600,
        cursor: 'pointer',
        transition: 'var(--transition-fast)',
        fontFamily: 'inherit',
      }}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: '0.85rem', marginTop: '0.5rem' }}>
      {message}
    </div>
  );
}
