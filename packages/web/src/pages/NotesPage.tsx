import { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';

export const NotesPage = () => {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModal] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [form, setForm] = useState({ id: '', title: '', body: '', linked_event_id: '' });
  const [viewNote, setViewNote] = useState<any | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [search, setSearch] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const load = async () => {
    try { setLoading(true); setNotes(await api.get<any[]>('/api/notes')); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (isModalOpen && textareaRef.current) {
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [isModalOpen]);

  const openCreate = () => {
    setForm({ id: '', title: '', body: '', linked_event_id: '' });
    setIsModal(true);
  };

  const openEdit = (n: any) => {
    setForm({ id: n.id, title: n.title, body: n.body ?? '', linked_event_id: n.linked_event_id ?? '' });
    setIsModal(true);
  };

  const openView = (n: any) => { setViewNote(n); setIsViewOpen(true); };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setIsSaving(true);
    try {
      const payload = { title: form.title, body: form.body, ...(form.linked_event_id ? { linked_event_id: form.linked_event_id } : {}) };
      if (form.id) { await api.put(`/api/notes/${form.id}`, payload); }
      else { await api.post('/api/notes', payload); }
      setIsModal(false);
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: form.id ? 'Note updated' : 'Note created' } }));
      load();
    } catch (err: any) {
      alert(`Save failed: ${err.message}`);
    } finally { setIsSaving(false); }
  };

  const deleteNote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this note?')) return;
    await api.delete(`/api/notes/${id}`); load();
  };

  const filtered = notes.filter(n =>
    n.title.toLowerCase().includes(search.toLowerCase()) || (n.body ?? '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Notes</h1>
          <p className="text-sec mt-1 text-sm">{notes.length} notes</p>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ New Note</button>
      </div>

      {/* Search */}
      <div className="mb-6">
        <input type="search" placeholder="Search notes…" value={search} onChange={e => setSearch(e.target.value)}
          style={{ maxWidth: '400px' }} />
      </div>

      {loading ? <div className="text-sec">Loading notes…</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1rem' }}>
          {filtered.map(n => (
            <div key={n.id} onClick={() => openView(n)}
              style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: '1.25rem', cursor: 'pointer', transition: 'all 0.15s', position: 'relative' }}
              className="surface-card"
              onMouseEnter={e => (e.currentTarget.style.boxShadow = 'var(--shadow-md)')}
              onMouseLeave={e => (e.currentTarget.style.boxShadow = 'var(--shadow-sm)')}
            >
              <h3 style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem', lineHeight: 1.3 }}>{n.title}</h3>
              {n.body && <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical' as any }}>{n.body}</p>}
              {!n.body && <p style={{ fontSize: '0.82rem', color: 'var(--color-text-tertiary)', fontStyle: 'italic' }}>Empty note…</p>}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--color-text-tertiary)' }}>{new Date(n.updated_at).toLocaleDateString()}</span>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <button onClick={e => { e.stopPropagation(); openEdit(n); }} title="Edit" style={{ padding: '0.25rem 0.4rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.8rem' }}>✎</button>
                  <button onClick={e => deleteNote(n.id, e)} title="Delete" style={{ padding: '0.25rem 0.4rem', background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--color-red)' }}>✕</button>
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div style={{ gridColumn: '1/-1', padding: '3rem', textAlign: 'center', border: '2px dashed var(--color-border)', borderRadius: 'var(--radius-lg)', color: 'var(--color-text-tertiary)' }}>
              {search ? `No notes matching "${search}"` : 'No notes yet — click + New Note to capture your thoughts.'}
            </div>
          )}
        </div>
      )}

      {/* View note modal */}
      {isViewOpen && viewNote && (
        <div className="modal-overlay" onClick={() => setIsViewOpen(false)}>
          <div className="modal" style={{ maxWidth: '660px' }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>{viewNote.title}</h2>
              <div className="flex gap-2">
                <button className="btn-secondary" onClick={() => { setIsViewOpen(false); openEdit(viewNote); }}>✎ Edit</button>
                <button onClick={() => setIsViewOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>✕</button>
              </div>
            </div>
            <div style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>{new Date(viewNote.updated_at).toLocaleString()}</div>
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: 'var(--color-text-primary)', fontSize: '0.95rem', maxHeight: '60vh', overflowY: 'auto' }}>{viewNote.body || <em style={{ color: 'var(--color-text-tertiary)' }}>Empty note</em>}</div>
          </div>
        </div>
      )}

      {/* Create/Edit modal */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModal(false)}>
          <div className="modal" style={{ display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">{form.id ? 'Edit Note' : 'New Note'}</h2>
              <button onClick={() => setIsModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>✕</button>
            </div>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="form-group">
                <label>Title *</label>
                <input required value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Note title…" autoFocus />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }} className="form-group">
                <label>Content</label>
                <textarea ref={textareaRef} value={form.body} onChange={e => setForm(p => ({ ...p, body: e.target.value }))}
                  placeholder="Write your note here…" style={{ flex: 1, resize: 'none', fontFamily: 'var(--font-sans)', fontSize: '0.95rem', lineHeight: 1.6 }} />
              </div>
              <div className="flex gap-3 mt-2">
                <button type="submit" className="btn-primary flex-1" disabled={isSaving}>{isSaving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Note'}</button>
                <button type="button" className="btn-secondary" onClick={() => setIsModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotesPage;
