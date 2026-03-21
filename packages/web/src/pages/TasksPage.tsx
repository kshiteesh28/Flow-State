import { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { TimePreference, TaskType, EnergyLevel } from '@secretary/shared';

const PRIORITY_LABELS: Record<number, { label: string; cls: string }> = {
  1: { label: 'High', cls: 'badge-red' },
  2: { label: 'Medium', cls: 'badge-orange' },
  3: { label: 'Low', cls: 'badge-green' },
};
const ENERGY_COLORS: Record<EnergyLevel, string> = {
  high: 'var(--color-green)',
  medium: 'var(--color-orange)',
  low: 'var(--color-text-tertiary)',
};
const TASK_TYPES: TaskType[] = ['deep_work','communication','admin','creative','review','meeting_prep','personal','fitness','mental_health'];
const ESTIMATE_PRESETS = [15, 30, 60, 120, 240];

interface TaskForm {
  id?: string; title: string; priority: 1|2|3; time_estimate: number;
  energy_level: EnergyLevel; task_type: TaskType; time_preference: TimePreference;
  is_splittable: boolean; due_ts?: number; project?: string; tags_str?: string;
  context?: string; pinned_time?: number; status: 'todo'|'done'|'cancelled';
}

const defaultForm: TaskForm = {
  title: '', priority: 2, time_estimate: 30, energy_level: 'medium',
  task_type: 'deep_work', time_preference: 'either', is_splittable: false, status: 'todo', tags_str: '',
};

export default function TasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [isModalOpen, setIsModal] = useState(false);
  const [form, setForm] = useState<TaskForm>(defaultForm);
  const [isSaving, setIsSaving] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const loadTasks = async () => {
    try {
      const data = await api.get<any[]>('/api/tasks');
      setTasks(data.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)));
    } catch (err) { console.error('Failed to load tasks', err); }
  };

  useEffect(() => { loadTasks(); }, []);

  const pf = <K extends keyof TaskForm>(k: K, v: TaskForm[K]) => setForm(p => ({ ...p, [k]: v }));

  const openCreate = () => { setForm(defaultForm); setIsModal(true); };
  const openEdit = (task: any) => {
    setForm({
      ...defaultForm, ...task,
      tags_str: Array.isArray(task.tags) ? task.tags.join(', ') : (task.tags ?? ''),
      due_ts: task.due_ts ?? undefined,
      pinned_time: task.pinned_time ?? undefined,
    });
    setIsModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setIsSaving(true);
    try {
      const { tags_str, ...baseForm } = form;
      if (baseForm.due_ts && baseForm.due_ts < Date.now() - 30000 && !form.id) {
        alert('Cannot create a task with a past due date');
        setIsSaving(false);
        return;
      }
      const payload = {
        ...baseForm,
        tags: tags_str ? tags_str.split(',').map(s => s.trim()).filter(Boolean).join(',') : null,
      };
      if (form.id) { await api.put(`/api/tasks/${form.id}`, payload); }
      else { await api.post('/api/tasks', payload); }
      setIsModal(false);
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: form.id ? 'Task updated' : 'Task created' } }));
      loadTasks();
    } catch (err: any) {
      alert(`Save failed: ${err.message}`);
    } finally { setIsSaving(false); }
  };

  const deleteTask = async (id: string) => {
    if (!confirm('Delete this task?')) return;
    await api.delete(`/api/tasks/${id}`); loadTasks();
  };

  const toggleDone = async (task: any) => {
    const ns = task.status === 'done' ? 'todo' : 'done';
    await api.put(`/api/tasks/${task.id}`, { ...task, status: ns, progress: ns === 'done' ? 100 : 0 });
    loadTasks();
  };

  // Drag and drop
  const onDragStart = (e: React.DragEvent, id: string) => { setDraggedId(id); e.dataTransfer.setData('text/plain', id); };
  const onDragOver = (e: React.DragEvent) => e.preventDefault();
  const onDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const srcId = e.dataTransfer.getData('text/plain');
    if (srcId === targetId) return;
    const todo = tasks.filter(t => t.status === 'todo');
    const src = todo.findIndex(t => t.id === srcId);
    const dst = todo.findIndex(t => t.id === targetId);
    if (src < 0 || dst < 0) return;
    const reordered = [...todo];
    const [item] = reordered.splice(src, 1);
    reordered.splice(dst, 0, item);
    setTasks([...reordered, ...tasks.filter(t => t.status !== 'todo')]);
    try { await api.put('/api/tasks/reorder', { ordered_ids: reordered.map(t => t.id) }); }
    catch { loadTasks(); }
    setDraggedId(null);
  };

  const todo = tasks.filter(t => t.status === 'todo');
  const done = tasks.filter(t => t.status === 'done');

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Tasks</h1>
          <p className="text-sec mt-1 text-sm">{todo.length} remaining · {done.length} completed</p>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ New Task</button>
      </div>

      <section className="mb-8">
        <h2 className="text-sm font-semibold text-tertiary uppercase tracking-wider mb-4">To Do</h2>
        {todo.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', border: '2px dashed var(--color-border)', borderRadius: 'var(--radius-lg)', color: 'var(--color-text-tertiary)' }}>
            No tasks yet — click <strong>+ New Task</strong> to get started.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {todo.map(task => (
              <TaskRow key={task.id} task={task} dragging={draggedId === task.id}
                onDragStart={e => onDragStart(e, task.id)} onDragOver={onDragOver} onDrop={e => onDrop(e, task.id)}
                onEdit={() => openEdit(task)} onToggle={() => toggleDone(task)} onDelete={() => deleteTask(task.id)}
              />
            ))}
          </div>
        )}
      </section>

      {done.length > 0 && (
        <section style={{ opacity: 0.65 }}>
          <h2 className="text-sm font-semibold text-tertiary uppercase tracking-wider mb-4">Completed ({done.length})</h2>
          <div className="flex flex-col gap-2">
            {done.map(task => (
              <TaskRow key={task.id} task={task} onToggle={() => toggleDone(task)} onDelete={() => deleteTask(task.id)} />
            ))}
          </div>
        </section>
      )}

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold">{form.id ? 'Edit Task' : 'New Task'}</h2>
              <button onClick={() => setIsModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>✕</button>
            </div>
            <form onSubmit={handleSave} className="flex flex-col">
              <div className="form-group">
                <label>Title *</label>
                <input required value={form.title} onChange={e => pf('title', e.target.value)} placeholder="What needs to be done?" autoFocus />
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="mb-4">
                <div>
                  <label>Priority</label>
                  <select value={form.priority} onChange={e => pf('priority', +e.target.value as 1|2|3)}>
                    <option value={1}>⚡ High</option><option value={2}>· Medium</option><option value={3}>↓ Low</option>
                  </select>
                </div>
                <div>
                  <label>Energy Level</label>
                  <select value={form.energy_level} onChange={e => pf('energy_level', e.target.value as EnergyLevel)}>
                    <option value="high">🔥 High</option><option value="medium">⚡ Medium</option><option value="low">🌙 Low</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="mb-4">
                <div>
                  <label>Task Type</label>
                  <select value={form.task_type} onChange={e => pf('task_type', e.target.value as TaskType)}>
                    {TASK_TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label>Time Preference</label>
                  <select value={form.time_preference} onChange={e => pf('time_preference', e.target.value as TimePreference)}>
                    <option value="morning">🌅 Morning</option><option value="evening">🌆 Evening</option><option value="either">🔄 Either</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Time Estimate</label>
                <div className="flex gap-2 mb-2" style={{ flexWrap: 'wrap' }}>
                  {ESTIMATE_PRESETS.map(p => (
                    <button key={p} type="button" onClick={() => pf('time_estimate', p)}
                      style={{ padding: '0.3rem 0.7rem', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', cursor: 'pointer', border: '1px solid var(--color-border-strong)', background: form.time_estimate === p ? 'var(--color-accent)' : 'transparent', color: form.time_estimate === p ? 'white' : 'inherit', transition: 'all 0.15s' }}>
                      {p >= 60 ? `${p / 60}h` : `${p}m`}
                    </button>
                  ))}
                </div>
                <input type="number" min={1} max={480} value={form.time_estimate} onChange={e => pf('time_estimate', +e.target.value)} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="mb-4">
                <div>
                  <label>Due Date</label>
                  <input type="datetime-local" value={form.due_ts ? new Date(form.due_ts).toISOString().slice(0, 16) : ''}
                    min={new Date().toISOString().slice(0, 16)}
                    onChange={e => pf('due_ts', e.target.value ? new Date(e.target.value).getTime() : undefined)} />
                </div>
                <div>
                  <label>Project</label>
                  <input value={form.project ?? ''} onChange={e => pf('project', e.target.value)} placeholder="Project name" />
                </div>
              </div>

              <div className="form-group">
                <label>Pinned Time <span className="text-tertiary">(Specific time to start this task)</span></label>
                <input type="time"
                  value={form.pinned_time != null ? `${String(Math.floor(form.pinned_time / 60)).padStart(2, '0')}:${String(form.pinned_time % 60).padStart(2, '0')}` : ''}
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) { pf('pinned_time', undefined); return; }
                    const [h, m] = val.split(':').map(Number);
                    pf('pinned_time', h * 60 + m);
                  }}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="form-group">
                <label>Tags (comma-separated)</label>
                <input value={form.tags_str ?? ''} onChange={e => pf('tags_str', e.target.value)} placeholder="design, urgent" />
              </div>

              <div className="form-group">
                <label>Context / Notes</label>
                <textarea rows={2} value={form.context ?? ''} onChange={e => pf('context', e.target.value)} placeholder="Additional context..." style={{ resize: 'vertical' }} />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }} className="mb-6">
                <input type="checkbox" checked={form.is_splittable} onChange={e => pf('is_splittable', e.target.checked)} style={{ width: '1.1rem', height: '1.1rem' }} />
                <span className="text-sm font-medium">Is Splittable <span className="text-tertiary">(can be split into multiple blocks)</span></span>
              </label>

              <div className="flex gap-3 mt-auto">
                <button type="submit" className="btn-primary flex-1" disabled={isSaving}>{isSaving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Task'}</button>
                <button type="button" className="btn-secondary" onClick={() => setIsModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskRow({ task, dragging, onDragStart, onDragOver, onDrop, onEdit, onToggle, onDelete }: {
  task: any; dragging?: boolean;
  onDragStart?: (e: React.DragEvent) => void; onDragOver?: (e: React.DragEvent) => void; onDrop?: (e: React.DragEvent) => void;
  onEdit?: () => void; onToggle?: () => void; onDelete?: () => void;
}) {
  const priority = PRIORITY_LABELS[task.priority ?? 2] ?? PRIORITY_LABELS[2];
  const done = task.status === 'done';
  return (
    <div draggable={!!onDragStart} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop}
      style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.9rem 1.1rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: `1px solid ${dragging ? 'var(--color-accent)' : 'var(--color-border)'}`, boxShadow: dragging ? 'none' : 'var(--shadow-sm)', opacity: dragging ? 0.4 : 1, cursor: onDragStart ? 'grab' : 'default', transition: 'all 0.15s' }}>
      {onDragStart && <span style={{ color: 'var(--color-text-tertiary)', cursor: 'grab', fontSize: '1rem', userSelect: 'none' }}>⠿</span>}
      <input type="checkbox" checked={done} onChange={onToggle} style={{ width: '1.1rem', height: '1.1rem', flexShrink: 0, accentColor: 'var(--color-accent)', cursor: 'pointer' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
          <span style={{ fontWeight: 600, fontSize: '0.95rem', textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--color-text-tertiary)' : 'var(--color-text-primary)' }}>{task.title}</span>
          <span className={priority.cls}>{priority.label}</span>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: ENERGY_COLORS[task.energy_level as EnergyLevel] ?? 'var(--color-text-tertiary)', flexShrink: 0 }} title={`Energy: ${task.energy_level}`} />
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {task.task_type && <span style={{ fontSize: '0.73rem', background: 'var(--color-border)', padding: '0.1rem 0.45rem', borderRadius: 'var(--radius-sm)', color: 'var(--color-text-secondary)' }}>{task.task_type.replace(/_/g, ' ')}</span>}
          {task.time_estimate && <span style={{ fontSize: '0.73rem', background: 'var(--color-border)', padding: '0.1rem 0.45rem', borderRadius: 'var(--radius-sm)', color: 'var(--color-text-secondary)' }}>{task.time_estimate >= 60 ? `${task.time_estimate/60}h` : `${task.time_estimate}m`}</span>}
          {task.time_preference && task.time_preference !== 'either' && <span style={{ fontSize: '0.73rem' }}>{task.time_preference === 'morning' ? '🌅' : '🌆'}</span>}
          {task.project && <span style={{ fontSize: '0.73rem', color: 'var(--color-accent)', fontWeight: 500 }}>#{task.project}</span>}
          {task.due_ts && <span style={{ fontSize: '0.73rem', color: 'var(--color-text-tertiary)' }}>due {new Date(task.due_ts).toLocaleDateString()}</span>}
          {task.pinned_time != null && <span style={{ fontSize: '0.73rem', color: 'var(--color-purple)', fontWeight: 500 }}>📌 {String(Math.floor(task.pinned_time / 60)).padStart(2,'0')}:{String(task.pinned_time % 60).padStart(2,'0')}</span>}
        </div>
        {task.is_splittable && (task.progress ?? 0) > 0 && (
          <div style={{ marginTop: '0.5rem', maxWidth: '200px' }}>
            <div className="progress-bar"><div className="progress-bar-fill" style={{ width: `${task.progress}%` }} /></div>
            <span style={{ fontSize: '0.7rem', color: 'var(--color-text-tertiary)' }}>{task.progress}%</span>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
        {onEdit && <button onClick={onEdit} title="Edit" style={{ padding: '0.35rem 0.5rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.85rem', lineHeight: 1 }}>✎</button>}
        {onDelete && <button onClick={onDelete} title="Delete" style={{ padding: '0.35rem 0.5rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.85rem', color: 'var(--color-red)', lineHeight: 1 }}>✕</button>}
      </div>
    </div>
  );
}
