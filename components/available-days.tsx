'use client';
import { WEEKDAYS } from '@/lib/careers';

/** "Which days are you available?": Monday to Sunday, as many as apply. Sent as one `availableDays` entry per ticked day. */
export function AvailableDays({ id, value, onChange }: { id: string; value: string[]; onChange: (days: string[]) => void }) {
  const toggle = (day: string, on: boolean) => onChange(on ? [...value, day] : value.filter(d => d !== day));
  return <div className="field-wrap full">
    <span className="field" id={id}>Which days are you available?<b> *</b></span><small>Choose all the days you can be at the centre.</small>
    <div className="choice-row" role="group" aria-labelledby={id}>
      {WEEKDAYS.map(day => <label key={day} className="check"><input type="checkbox" name="availableDays" value={day} checked={value.includes(day)} onChange={e => toggle(day, e.target.checked)}/><span>{day}</span></label>)}
    </div>
  </div>;
}
