import { useState, useEffect } from 'react';
import { api } from '../services/api';

export const RemindersPage = () => {
  const [reminders, setReminders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModal] = useState(false);
  const [form, setForm] = useState({ id: '', title: '', trigger_dt: '', repeat_rule: '' });
  const [isSaving, setIsSaving] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setReminders(await api.get<any[]>('/api/reminders'));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => {
    const dt = new Date(Date.now() + 3600000).toISOString().slice(0, 16);
    setForm({ id: '', title: '', trigger_dt: dt, repeat_rule: '' });
    setIsModal(true);
  };

  const openEdit = (r: any) => {
    setForm({ id: r.id, title: r.title, trigger_dt: new Date(r.trigger_ts).toISOString().slice(0, 16), repeat_rule: r.repeat_rule ?? '' });
    setIsModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.trigger_dt) return;
    setIsSaving(true);
    try {
      const ts = new Date(form.trigger_dt).getTime();
      if (ts < Date.now() - 30000 && !form.id) {
        alert('Cannot create a reminder in the past');
        setIsSaving(false);
        return;
      }
      const payload = {
        title: form.title,
        trigger_ts: ts,
        ...(form.repeat_rule ? { repeat_rule: form.repeat_rule } : {}),
      };
      if (form.id) { await api.put(`/api/reminders/${form.id}`, payload); }
      else { await api.post('/api/reminders', payload); }
      setIsModal(false);
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: form.id ? 'Reminder updated' : 'Reminder created' } }));
      load();
    } catch (err: any) {
      alert(`Save failed: ${err.message}`);
    } finally { setIsSaving(false); }
  };

  const dismiss = async (id: string) => {
    await api.patch(`/api/reminders/${id}`, { status: 'dismissed' }); load();
  };

  const snooze = async (id: string) => {
    const until = Date.now() + 15 * 60 * 1000;
    await api.patch(`/api/reminders/${id}`, { status: 'snoozed', snooze_until_ts: until }); load();
  };

  const deleteReminder = async (id: string) => {
    if (!confirm('Delete this reminder?')) return;
    await api.delete(`/api/reminders/${id}`); load();
  };

  const active   = reminders.filter(r => r.status === 'active');
  const snoozed  = reminders.filter(r => r.status === 'snoozed');
  const past     = reminders.filter(r => r.status === 'dismissed');

  const RCard = ({ r }: { r: any }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem 1.25rem', background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', boxShadow: 'var(--shadow-sm)', transition: 'all 0.15s' }}>
      <div style={{ fontSize: '1.5rem' }}>{r.status === 'snoozed' ? '💤' : '⏰'}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600 }}>{r.title}</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
          {r.status === 'snoozed' && r.snooze_until_ts ? `Snoozed until ${new Date(r.snooze_until_ts).toLocaleString()}` : `Triggers: ${new Date(r.trigger_ts).toLocaleString()}`}
          {r.repeat_rule && ` · Repeats ${r.repeat_rule}`}
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        <button onClick={() => openEdit(r)} title="Edit" style={{ padding: '0.35rem 0.5rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.85rem' }}>✎</button>
        {r.status === 'active' && <button onClick={() => snooze(r.id)} title="Snooze 15m" style={{ padding: '0.35rem 0.7rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.78rem' }}>💤 15m</button>}
        <button onClick={() => dismiss(r.id)} title="Dismiss" style={{ padding: '0.35rem 0.7rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.78rem', color: 'var(--color-green)' }}>✓ Done</button>
        <button onClick={() => deleteReminder(r.id)} title="Delete" style={{ padding: '0.35rem 0.5rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.85rem', color: 'var(--color-red)' }}>✕</button>
      </div>
    </div>
  );

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Reminders</h1>
          <p className="text-sec mt-1 text-sm">{active.length} active · {snoozed.length} snoozed</p>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ New Reminder</button>
      </div>

      {loading ? <div className="text-sec">Loading reminders…</div> : (
        <>
          {active.length === 0 && snoozed.length === 0 && (
            <div style={{ padding: '3rem', textAlign: 'center', border: '2px dashed var(--color-border)', borderRadius: 'var(--radius-lg)', color: 'var(--color-text-tertiary)' }}>No active reminders — click <strong>+ New Reminder</strong> to add one.</div>
          )}
          {active.length > 0 && (
            <section className="mb-6">
              <h2 className="text-sm font-semibold text-tertiary uppercase tracking-wider mb-3">Active</h2>
              <div className="flex flex-col gap-3">{active.map(r => <RCard key={r.id} r={r} />)}</div>
            </section>
          )}
          {snoozed.length > 0 && (
            <section className="mb-6" style={{ opacity: 0.7 }}>
              <h2 className="text-sm font-semibold text-tertiary uppercase tracking-wider mb-3">Snoozed</h2>
              <div className="flex flex-col gap-3">{snoozed.map(r => <RCard key={r.id} r={r} />)}</div>
            </section>
          )}
          {past.length > 0 && (
            <details style={{ marginTop: '1rem' }}>
              <summary style={{ cursor: 'pointer', fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '0.5rem', userSelect: 'none' }}>Show dismissed ({past.length})</summary>
              <div className="flex flex-col gap-2" style={{ opacity: 0.5, marginTop: '0.5rem' }}>{past.map(r => <RCard key={r.id} r={r} />)}</div>
            </details>
          )}
        </>
      )}

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold">{form.id ? 'Edit Reminder' : 'New Reminder'}</h2>
              <button onClick={() => setIsModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>✕</button>
            </div>
            <form onSubmit={handleSave} className="flex flex-col">
              <div className="form-group">
                <label>Title *</label>
                <input required value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Call dentist, Submit report…" autoFocus />
              </div>
                <input type="datetime-local" required value={form.trigger_dt} 
                  min={new Date().toISOString().slice(0, 16)}
                  onChange={e => setForm(p => ({ ...p, trigger_dt: e.target.value }))} />
              <div className="form-group">
                <label>Repeat</label>
                <select value={form.repeat_rule} onChange={e => setForm(p => ({ ...p, repeat_rule: e.target.value }))}>
                  <option value="">No repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
              <div className="flex gap-3 mt-4">
                <button type="submit" className="btn-primary flex-1" disabled={isSaving}>{isSaving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Reminder'}</button>
                <button type="button" className="btn-secondary" onClick={() => setIsModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RemindersPage;
