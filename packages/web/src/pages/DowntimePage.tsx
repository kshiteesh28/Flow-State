import { useState, useEffect } from 'react';
import { api } from '../services/api';

interface DowntimeItem {
  id: string;
  title: string;
  category: string;
  estimated_mins: number;
  priority: number;
  status: string;
  created_at: number;
}

export default function DowntimePage() {
  const [items, setItems] = useState<DowntimeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemForm, setItemForm] = useState({ title: '', category: 'research', estimated_mins: 30, priority: 2 });
  const [isAdding, setIsAdding] = useState(false);

  const loadItems = async () => {
    setLoading(true);
    try {
      const data = await api.get<DowntimeItem[]>('/api/downtime');
      setItems(data);
    } catch (err) {
      console.error('Failed to load downtime items', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadItems(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.title.trim()) return;
    setIsAdding(true);
    try {
      await api.post('/api/downtime', itemForm);
      setItemForm({ title: '', category: 'research', estimated_mins: 30, priority: 2 });
      loadItems();
    } catch (err) {
      alert('Failed to add item');
    } finally {
      setIsAdding(false);
    }
  };

  const handleComplete = async (id: string) => {
    try {
      await api.post(`/api/downtime/${id}/complete`, {});
      loadItems();
    } catch (err) {
      alert('Action failed');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Remove this item?')) return;
    try {
      await api.delete(`/api/downtime/${id}`);
      loadItems();
    } catch (err) {
      alert('Delete failed');
    }
  };

  return (
    <div className="fade-in" style={{ margin: '0 auto' }}>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Downtime Pipeline</h1>
          <p className="text-sec mt-1 text-sm">Activities for when you have unexpected free time</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '2rem', alignItems: 'start' }}>
        {/* Main List */}
        <section>
          {loading ? (
            <div className="skeleton" style={{ height: '300px', borderRadius: 'var(--radius-lg)' }} />
          ) : items.length === 0 ? (
            <div style={{ padding: '4rem', textAlign: 'center', background: 'var(--color-surface)', borderRadius: 'var(--radius-lg)', border: '2px dashed var(--color-border)' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>🍦</div>
              <p style={{ color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>Your pipeline is empty.</p>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-tertiary)' }}>Add things you'd like to do if a meeting is cancelled or you finish early.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {items.map(item => (
                <div key={item.id} className="card flex items-center gap-4 hover-lift" style={{ padding: '1rem 1.25rem' }}>
                  <div style={{ flex: 1 }}>
                    <div className="flex items-center gap-2 mb-1">
                      <span style={{ fontWeight: 600 }}>{item.title}</span>
                      <span className="badge-blue" style={{ fontSize: '0.65rem' }}>{item.category}</span>
                    </div>
                    <div className="flex items-center gap-3 text-tertiary" style={{ fontSize: '0.75rem' }}>
                      <span>⏳ {item.estimated_mins}m</span>
                      <span>⭐ Priority {item.priority}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button className="btn-secondary" style={{ padding: '0.4rem 0.6rem', color: 'var(--color-green)' }} onClick={() => handleComplete(item.id)}>✓</button>
                    <button className="btn-secondary" style={{ padding: '0.4rem 0.6rem', color: 'var(--color-red)' }} onClick={() => handleDelete(item.id)}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Add Side Form */}
        <aside className="card" style={{ position: 'sticky', top: '2rem' }}>
          <h2 className="text-lg font-semibold mb-4">Add to Pipeline</h2>
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <div className="form-group">
              <label>What would you do?</label>
              <input required value={itemForm.title} onChange={e => setItemForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Read 'Deep Work' chapter 2" />
            </div>
            <div className="form-group">
              <label>Category</label>
              <select value={itemForm.category} onChange={e => setItemForm(f => ({ ...f, category: e.target.value }))}>
                <option value="research">Research</option>
                <option value="reading">Reading</option>
                <option value="coding">Coding</option>
                <option value="admin">Admin</option>
                <option value="rest">Rest/Personal</option>
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label>Minutes</label>
                <input type="number" min={5} max={180} value={itemForm.estimated_mins} onChange={e => setItemForm(f => ({ ...f, estimated_mins: +e.target.value }))} />
              </div>
              <div className="form-group">
                <label>Priority</label>
                <select value={itemForm.priority} onChange={e => setItemForm(f => ({ ...f, priority: +e.target.value }))}>
                  <option value={1}>1 (High)</option>
                  <option value={2}>2 (Normal)</option>
                  <option value={3}>3 (Low)</option>
                </select>
              </div>
            </div>
            <button type="submit" className="btn-primary w-full mt-2" disabled={isAdding}>
              {isAdding ? 'Adding…' : 'Add Activity'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
