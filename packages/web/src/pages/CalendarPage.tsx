import { useState, useEffect } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { api } from '../services/api';
import { useEventStream } from '../services/sse';
import NegotiatorModal from '../components/NegotiatorModal';

const defaultForm = { id: '', title: '', start_dt: '', end_dt: '', all_day: false, location: '', description: '' };

const toLocalISO = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

export const CalendarPage = () => {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModal] = useState(false);
  const [form, setForm] = useState({ ...defaultForm });
  const [isSaving, setIsSaving] = useState(false);
  const [conflictData, setConflictData] = useState<any>(null);

  const load = async () => {
    try {
      setLoading(true);
      const startMs = Date.now() - 30 * 86400000;
      const endMs   = Date.now() + 90 * 86400000;
      const res = await api.get<any[]>(`/api/events?start=${startMs}&end=${endMs}`);
      setEvents(res ?? []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useEventStream((type: string, payload: any) => {
    if (type === 'data.changed' && payload?.entity === 'event') load();
  });

  const openCreate = (startDt?: string, endDt?: string, allDay?: boolean) => {
    const now = new Date();
    const start = startDt ?? toLocalISO(new Date(Math.ceil(now.getTime() / 1800000) * 1800000));
    const end   = endDt   ?? toLocalISO(new Date(new Date(start).getTime() + 3600000));
    setForm({ ...defaultForm, start_dt: start, end_dt: end, all_day: allDay ?? false });
    setIsModal(true);
  };

  const openEdit = (event: any) => {
    setForm({
      id: event.id, title: event.title,
      start_dt: toLocalISO(new Date(event.start_ts)),
      end_dt:   toLocalISO(new Date(event.end_ts)),
      all_day: event.all_day, location: event.location ?? '', description: event.description ?? '',
    });
    setIsModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    
    const start_ts = new Date(form.start_dt).getTime();
    const end_ts = new Date(form.end_dt).getTime();
    
    if (start_ts < Date.now() - 30000 && !form.id) {
      alert('Cannot create an event in the past');
      setIsSaving(false);
      return;
    }

    const payload: any = {
      title: form.title,
      start_ts,
      end_ts,
      all_day:  form.all_day,
      ...(form.location    ? { location:    form.location }    : {}),
      ...(form.description ? { description: form.description } : {}),
    };

    try {
      if (form.id) { await api.put(`/api/events/${form.id}`, payload); }
      else         { await api.post('/api/events', payload); }
      setIsModal(false);
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: form.id ? 'Event updated' : 'Event scheduled' } }));
      load();
    } catch (err: any) {
      if (err.status === 409 && err.task) {
        setConflictData({ task: err.task, event: { ...payload } });
        return;
      }
      alert(`Save failed: ${err.message}`);
    } finally { setIsSaving(false); }
  };

  const handleDateSelect = (selectInfo: any) => {
    const cal = selectInfo.view.calendar;
    cal.unselect();
    openCreate(
      toLocalISO(selectInfo.start),
      toLocalISO(selectInfo.end),
      selectInfo.allDay,
    );
  };

  const handleEventClick = (info: any) => {
    const ev = events.find(e => e.id === info.event.id);
    if (ev) openEdit(ev);
  };

  const handleDelete = async () => {
    if (!form.id) return;
    if (!confirm(`Delete "${form.title}"?`)) return;
    await api.delete(`/api/events/${form.id}`);
    setIsModal(false); load();
  };

  const fcEvents = events.map(e => ({
    id: e.id, title: e.title,
    start: new Date(e.start_ts), end: new Date(e.end_ts), allDay: e.all_day,
    extendedProps: { location: e.location, description: e.description },
  }));

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Calendar</h1>
          <p className="text-sec mt-1 text-sm">{events.length} events loaded</p>
        </div>
        <button className="btn-primary" onClick={() => openCreate()}>+ New Event</button>
      </div>

      {loading && events.length === 0 ? (
        <div className="text-sec">Loading calendar…</div>
      ) : (
        <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="timeGridWeek"
            headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }}
            selectable timeZone="local" selectMirror dayMaxEvents
            events={fcEvents}
            select={handleDateSelect}
            eventClick={handleEventClick}
            height="calc(100vh - 220px)"
          />
        </div>
      )}

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold">{form.id ? 'Edit Event' : 'New Event'}</h2>
              <button onClick={() => setIsModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>✕</button>
            </div>
            <form onSubmit={handleSave} className="flex flex-col">
              <div className="form-group">
                <label>Title *</label>
                <input required value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Event title" autoFocus />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }} className="mb-4">
                <input type="checkbox" checked={form.all_day} onChange={e => setForm(p => ({ ...p, all_day: e.target.checked }))} />
                <span className="text-sm">All day event</span>
              </label>
              {!form.all_day && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="mb-4">
                  <div><label>Start *</label>
                    <input required type="datetime-local" value={form.start_dt} 
                      min={new Date().toISOString().slice(0, 16)}
                      onChange={e => setForm(p => ({ ...p, start_dt: e.target.value }))} />
                  </div>
                  <div><label>End *</label>
                    <input required type="datetime-local" value={form.end_dt} 
                      min={form.start_dt || new Date().toISOString().slice(0, 16)}
                      onChange={e => setForm(p => ({ ...p, end_dt: e.target.value }))} />
                  </div>
                </div>
              )}
              <div className="form-group">
                <label>Location</label>
                <input value={form.location} onChange={e => setForm(p => ({ ...p, location: e.target.value }))} placeholder="Room, URL, or address…" />
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea rows={3} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Agenda, notes…" />
              </div>
              <div className="flex gap-3 mt-4">
                <button type="submit" className="btn-primary flex-1" disabled={isSaving}>{isSaving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Event'}</button>
                {form.id && <button type="button" onClick={handleDelete} style={{ padding: '0.65rem 1rem', border: '1px solid var(--color-red)', borderRadius: 'var(--radius-md)', color: 'var(--color-red)', background: 'none', cursor: 'pointer', fontWeight: 600 }}>Delete</button>}
                <button type="button" className="btn-secondary" onClick={() => setIsModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {conflictData && (
        <NegotiatorModal 
          conflictingTask={conflictData.task} 
          eventData={conflictData.event}
          onClose={() => setConflictData(null)}
          onResolve={() => {
            setConflictData(null);
            setIsModal(false);
            load();
          }}
        />
      )}
    </div>
  );
};

export default CalendarPage;
