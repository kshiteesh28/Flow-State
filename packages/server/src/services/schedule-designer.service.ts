import { Task, Event, ScheduleBlock, OverflowSuggestion, EnergyLevel } from '@secretary/shared';
import { getConfig } from '../config';

export class ScheduleDesignerService {
  private msToMinuteOfDay(ms: number, dateStr: string): number {
    const d = new Date(ms);
    const ref = new Date(dateStr + 'T00:00:00');
    return Math.floor((d.getTime() - ref.getTime()) / 60000);
  }

  private parseTime(timeStr: string): number {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  }

  private getEnergyBand(minute: number): EnergyLevel {
    // arbitrary simple energy band
    if (minute >= 480 && minute < 660) return "high"; // 8am-11am
    if (minute >= 660 && minute < 720) return "medium"; // 11am-12pm
    if (minute >= 750 && minute < 840) return "low"; // 12:30pm-2pm
    return "medium";
  }

  public designSchedule(
    dateStr: string,
    tasks: Task[],
    events: Event[],
    fromMinuteOfDay?: number
  ): { blocks: ScheduleBlock[], overflow: OverflowSuggestion[] } {
    const config = getConfig().proactive;
    const dayStartMin = this.parseTime(config.scheduleDayStart);
    const dayEndMin = this.parseTime(config.scheduleDayEnd);
    const lunchStart = this.parseTime(config.scheduleLunchStartTime);
    const lunchEnd = lunchStart + config.scheduleLunchDurationMin;
    const dinnerStart = this.parseTime(config.scheduleDinnerStartTime);
    const dinnerEnd = dinnerStart + config.scheduleDinnerDurationMin;
    
    const weights = config.scheduleWeights || {
      urgency: 3,
      importance: 3,
      deadline_pressure: 2,
      energy_fit: 1.5,
      context_bonus: 1,
      time_pref_fit: 4
    };

    // 1. Filter out pinned tasks and adjust time_estimates for regular tasks
    const pinnedTasks = tasks.filter(t => t.pinned_time !== undefined && t.pinned_time !== null);
    const pendingTasks = tasks.filter(t => t.pinned_time === undefined || t.pinned_time === null).map(t => ({
      ...t,
      remaining_estimate: Math.max(15, Math.ceil((t.time_estimate || 30) * (100 - (t.progress || 0)) / 100))
    }));

    // 2. Fixed blocks (meetings with buffers, lunch, dinner, flex anchors, and pinned tasks)
    const blocks: ScheduleBlock[] = [];
    
    // Pinned Tasks (treated as fixed events)
    pinnedTasks.forEach(t => {
      const startMin = t.pinned_time!;
      const duration = Math.max(15, Math.ceil((t.time_estimate || 30) * (100 - (t.progress || 0)) / 100));
      blocks.push({
        type: 'task',
        start_ts: startMin,
        end_ts: startMin + duration,
        title: t.title,
        task_id: t.id,
        energy_band: t.energy_level
      });
    });

    // Lunch & Dinner
    blocks.push({ type: 'lunch', start_ts: lunchStart, end_ts: lunchEnd, title: 'Lunch', energy_band: 'medium' });
    blocks.push({ type: 'dinner', start_ts: dinnerStart, end_ts: dinnerEnd, title: 'Dinner', energy_band: 'low' });

    // Flex anchors (architectural requirement: 4 anchors taking total 15% of day)
    const flexMinutes = Math.round(((dayEndMin - dayStartMin) * 0.15) / 4);
    const flexAnchors = [600, 840, 960, 1200]; // 10am, 2pm, 4pm, 8pm
    flexAnchors.forEach(m => {
      if (m >= dayStartMin && m < dayEndMin) {
        // Only add flex if it doesn't overlap a pinned task or event significantly
        if (!blocks.some(b => m < b.end_ts && (m + flexMinutes) > b.start_ts)) {
          blocks.push({ type: 'flex', start_ts: m, end_ts: m + flexMinutes, title: 'Flex Space', energy_band: 'low' });
        }
      }
    });

    // Events with buffers
    events.forEach(e => {
      const startMin = this.msToMinuteOfDay(e.start_ts, dateStr);
      const endMin = this.msToMinuteOfDay(e.end_ts, dateStr);
      if (startMin >= 0 && endMin <= 1440) {
        // Buffer before
        const beforeStart = Math.max(dayStartMin, startMin - config.scheduleBufferBeforeMeetingMin);
        if (beforeStart < startMin) {
          blocks.push({ type: 'buffer', start_ts: beforeStart, end_ts: startMin, title: 'Pre-meeting buffer', energy_band: 'low' });
        }
        
        // Meeting
        blocks.push({ type: 'meeting', start_ts: startMin, end_ts: endMin, title: e.title, event_id: e.id, energy_band: 'medium' });
        
        // Buffer after
        const afterEnd = Math.min(dayEndMin, endMin + config.scheduleBufferAfterMeetingMin);
        if (afterEnd > endMin) {
          blocks.push({ type: 'buffer', start_ts: endMin, end_ts: afterEnd, title: 'Post-meeting buffer', energy_band: 'low' });
        }
      }
    });

    // Deduplicate/Clean overlapping blocks (sort for consistency)
    blocks.sort((a, b) => a.start_ts - b.start_ts);

    // 3. Score tasks for each potential slot
    const minStart = fromMinuteOfDay !== undefined ? Math.max(dayStartMin, fromMinuteOfDay) : dayStartMin;
    const overflow: OverflowSuggestion[] = [];
    
    let currentMin = minStart;
    const step = 15;
    
    // Greedy placement with scoring
    const MAX_ITERATIONS = pendingTasks.length * 100 + 1; // Safeguard
    let iterations = 0;

    while (pendingTasks.length > 0 && iterations < MAX_ITERATIONS) {
      iterations++;
      let bestTaskIdx = -1;
      let bestSlotStart = -1;
      let bestScore = -Infinity;

      // Find the absolute best task + slot combination available
      // We check from minStart up to dayEndMin in 15min increments where there is no block
      for (let m = minStart; m < dayEndMin; m += 15) {
        // Skip if blocked
        if (blocks.some(b => m >= b.start_ts && m < b.end_ts)) continue;

        const currentEnergy = this.getEnergyBand(m);

        pendingTasks.forEach((t, idx) => {
          let score = 0;
          // Urgency
          if (t.due_ts && t.due_ts < Date.now()) score += weights.urgency * 10;
          else if (t.due_ts && t.due_ts < Date.now() + 86400000) score += weights.urgency * 8;
          
          // Importance
          score += weights.importance * (t.priority === 1 ? 10 : t.priority === 2 ? 5 : 2);
          
          // Energy fit
          if (t.energy_level === currentEnergy) score += weights.energy_fit * 5;
          
          // Time preference
          if (t.time_preference === 'morning' && m < 720) score += weights.time_pref_fit * 5;
          else if (t.time_preference === 'evening' && m >= 1020) score += weights.time_pref_fit * 5;

          // Added context bonus logic per documentation
          if (blocks.length > 0) {
            const lastTask = blocks.filter(b => b.type === 'task').pop();
            if (lastTask && lastTask.end_ts === m && lastTask.energy_band === t.energy_level) {
              score += weights.context_bonus * 3;
            }
          }

          if (score > bestScore) {
            bestScore = score;
            bestTaskIdx = idx;
            bestSlotStart = m;
          }
        });
      }

      if (bestTaskIdx > -1 && bestSlotStart > -1) {
        const t = pendingTasks[bestTaskIdx];
        const duration = t.is_splittable ? Math.min(t.remaining_estimate, 90) : t.remaining_estimate; 
        
        // Find next collision
        const nextBlock = blocks.filter(b => b.start_ts >= bestSlotStart).sort((a,b) => a.start_ts - b.start_ts)[0];
        const maxContiguousGap = (nextBlock ? nextBlock.start_ts : dayEndMin) - bestSlotStart;
        const fitDuration = Math.min(duration, maxContiguousGap);
        
        // For non-splittable tasks, we ONLY schedule it if it fits entirely in this gap
        const canFit = t.is_splittable ? (fitDuration >= 15) : (fitDuration >= t.remaining_estimate);

        if (canFit) {
          blocks.push({
            type: 'task',
            start_ts: bestSlotStart,
            end_ts: bestSlotStart + fitDuration,
            title: t.title,
            task_id: t.id,
            energy_band: t.energy_level
          });
          
          t.remaining_estimate -= fitDuration;
          if (t.remaining_estimate <= 0) {
            pendingTasks.splice(bestTaskIdx, 1);
          }
        } else {
           // Not enough room for this task here (or non-splittable can't fit).
           // If we're greedy and couldn't find ANY other task, we'd eventually break.
           // However, to prevent a single big task from blocking all smaller tasks,
           // we should ideally mark this task as "un-schedulable" for this iteration.
           // For this simplified logic, we'll mark this task as processed to avoid an infinite loop
           // if it truly can't fit anywhere in the current day's gaps.
           pendingTasks.splice(bestTaskIdx, 1);
        }
      } else {
        // No slots left or no tasks fit
        break;
      }
    }

    // 3.5 Insert Microbreaks per Architecture specs
    blocks.sort((a, b) => a.start_ts - b.start_ts);
    
    for (let i = 0; i < blocks.length - 1; i++) {
        const current = blocks[i];
        const next = blocks[i+1];

        if (current.type === 'task' && next.type === 'task') {
             // Are they contiguous?
             if (current.end_ts === next.start_ts) {
                 // Calculate contiguous duration backward to see if it exceeds 90m
                 let contiguousDuration = current.end_ts - current.start_ts;
                 let j = i - 1;
                 while (j >= 0 && blocks[j].type === 'task' && blocks[j].end_ts === blocks[j+1].start_ts) {
                     contiguousDuration += (blocks[j].end_ts - blocks[j].start_ts);
                     j--;
                 }
                 
                 if (contiguousDuration >= 90) {
                     // Insert a 5 minute Micro-break
                     if (next.end_ts - next.start_ts > 15) {
                         next.start_ts += 5;
                         blocks.splice(i + 1, 0, {
                             type: 'break',
                             start_ts: current.end_ts,
                             end_ts: current.end_ts + 5,
                             title: 'Micro-break',
                             energy_band: 'low'
                         });
                         i++; // skip the newly inserted break
                     }
                 }
             }
        }
    }

    // 3.6 The Palate Cleanser: Insert 10m break between back-to-back High Energy tasks
    blocks.sort((a, b) => a.start_ts - b.start_ts);
    for (let i = 0; i < blocks.length - 1; i++) {
      const current = blocks[i];
      const next = blocks[i+1];

      if (current.type === 'task' && next.type === 'task' && 
          current.energy_band === 'high' && next.energy_band === 'high' &&
          current.end_ts === next.start_ts) {
        
        const cleanserDuration = 10;
        const wellnessNudges = getConfig().nudgeMessages.wellness;
        const nudges = Object.values(wellnessNudges).flat() as string[];
        const title = nudges.length > 0 ? nudges[Math.floor(Math.random() * nudges.length)] : 'Palate Cleanser (Stretch)';

        // Insert cleanser
        blocks.splice(i + 1, 0, {
          type: 'break',
          start_ts: current.end_ts,
          end_ts: current.end_ts + cleanserDuration,
          title: `Palate Cleanser: ${title}`,
          energy_band: 'low'
        });

        // Shift next items or trim if collision with pinned
        let collisionIdx = -1;
        for (let j = i + 2; j < blocks.length; j++) {
          const b = blocks[j];
          // Check if this block is pinned or a meeting
          if (b.type === 'meeting' || b.type === 'lunch' || b.type === 'dinner') {
            collisionIdx = j;
            break;
          }
        }

        if (collisionIdx === -1) {
          // Pure shift for everything after cleanser
          for (let j = i + 2; j < blocks.length; j++) {
            blocks[j].start_ts += cleanserDuration;
            blocks[j].end_ts += cleanserDuration;
          }
        } else {
          // Trim the task that was just split to make room, without shifting fixed items
          // Or more simply for this greedy impl: shift up to the collision
          for (let j = i + 2; j < collisionIdx; j++) {
            blocks[j].start_ts += cleanserDuration;
            blocks[j].end_ts += cleanserDuration;
            // Ensure we don't bleed into the fixed block
            if (blocks[j].end_ts > blocks[collisionIdx].start_ts) {
               blocks[j].end_ts = blocks[collisionIdx].start_ts;
            }
          }
        }
        i++; // skip inserted break
      }
    }

    // 4. Handle overflow
    pendingTasks.forEach(t => {
      if (t.priority === 1) overflow.push({ task_id: t.id, action: 'trim', suggested_estimate: 15 });
      else overflow.push({ task_id: t.id, action: 'defer' });
    });

    blocks.sort((a, b) => a.start_ts - b.start_ts);

    // Convert to real timestamps
    const refTime = new Date(dateStr + 'T00:00:00').getTime();
    blocks.forEach(b => {
      b.start_ts = refTime + b.start_ts * 60000;
      b.end_ts = refTime + b.end_ts * 60000;
    });

    return { blocks, overflow };
  }

  public rescheduleFromNow(dateStr: string, tasks: Task[], events: Event[]): { blocks: ScheduleBlock[], overflow: OverflowSuggestion[] } {
    const nowMin = this.msToMinuteOfDay(Date.now(), dateStr);
    return this.designSchedule(dateStr, tasks, events, nowMin);
  }
}
