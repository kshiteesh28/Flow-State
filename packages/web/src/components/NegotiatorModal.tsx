import { api } from '../services/api';

interface NegotiatorModalProps {
  conflictingTask: any;
  eventData: any;
  onClose: () => void;
  onResolve: () => void;
}

export default function NegotiatorModal({ conflictingTask, eventData, onClose, onResolve }: NegotiatorModalProps) {
  const handleMoveTask = async () => {
    try {
      await api.post(`/api/tasks/${conflictingTask.id}/negotiate-reschedule`, {});
      // Now save the event since we resolved the conflict by moving the task
      await api.post('/api/events?force=true', eventData);
      window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: `Moved "${conflictingTask.title}" and scheduled "${eventData.title}"` } }));
      onResolve();
    } catch (err) {
      alert('Failed to reschedule task');
    }
  };

  const handleDeclineMeeting = () => {
    // Option B: Just close and don't save the meeting
    onClose();
    window.dispatchEvent(new CustomEvent('secretary.success', { detail: { message: `Meeting "${eventData.title}" declined to preserve deep work.` } }));
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal" style={{ maxWidth: '440px' }}>
        <div className="flex items-center gap-3 mb-4">
          <div style={{ fontSize: '2rem' }}>🤝</div>
          <h2 className="text-xl font-bold">Conflict Negotiator</h2>
        </div>
        
        <p className="mb-6 leading-relaxed">
          This meeting overlaps with your bulky task: <strong>{conflictingTask.title}</strong>. 
          How should your secretary handle this?
        </p>

        <div className="flex flex-col gap-3">
          <button className="btn-primary" onClick={handleMoveTask} style={{ padding: '0.8rem' }}>
            Option A: Reschedule "{conflictingTask.title}" to Tomorrow & Accept Meeting
          </button>
          <button className="btn-secondary" onClick={handleDeclineMeeting} style={{ padding: '0.8rem' }}>
            Option B: Decline Meeting and Keep Focus Session
          </button>
          <button onClick={onClose} style={{ marginTop: '0.5rem', background: 'none', border: 'none', color: 'var(--color-text-tertiary)', fontSize: '0.85rem', cursor: 'pointer' }}>
            Decide Later
          </button>
        </div>
      </div>
    </div>
  );
}
