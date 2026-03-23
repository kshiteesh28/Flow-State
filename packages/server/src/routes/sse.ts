import { Elysia } from 'elysia';
import { eventBus } from '../scheduler/event-bus';
import { Stream } from '@elysiajs/stream';
import { logger } from '../config/logger';

export const sseRouter = new Elysia({ prefix: '/api/events/stream' })
  .get('/', () => {
    logger.info('[SSE] New client connection');
    
    return new Stream((stream) => {
      const id = Math.random().toString(36).substring(7);
      let isClosed = false;
      
      const dispatch = async (type: string, payload: any) => {
        if (isClosed) return;
        try {
          await stream.send({ type, payload });
        } catch (err) {
          // It's possible the controller is already closed even before we send,
          // or during the send. We catch it and ensure cleanup is only done once.
          if (!isClosed) {
            logger.warn(`[SSE] Send failed for client ${id}, cleaning up`);
            cleanup();
          }
        }
      };

      const listeners: Record<string, (p: any) => void> = {
        'reminder.due': (p) => dispatch('reminder.due', p),
        'break.suggested': (p) => dispatch('break.suggested', p),
        'brief.ready': (p) => dispatch('brief.ready', p),
        'meeting.approaching': (p) => dispatch('meeting.approaching', p),
        'data.changed': (p) => dispatch('data.changed', p),
        'flowstate.nudge': (p) => dispatch('flowstate.nudge', p),
        'config.changed': (p) => dispatch('config.changed', p)
      };

      for (const [event, listener] of Object.entries(listeners)) {
        eventBus.on(event, listener);
      }

      const keepaliveIntervalId = setInterval(() => {
        if (!isClosed) {
          dispatch('keepalive', { timestamp: Date.now() });
        }
      }, 30000);

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;
        
        logger.info(`[SSE] Cleaning up client ${id}`);
        clearInterval(keepaliveIntervalId);
        
        for (const [event, listener] of Object.entries(listeners)) {
          eventBus.off(event, listener);
        }
      };

      return cleanup;
    });
  });
