import { useState } from 'react';
import { MAX_PERIODS, type Entry, type Period } from '../../shared/types';
import { formatHM } from '../calc';
import { DurationInput } from './DurationInput';

interface Props {
  date: string;
  entry: Entry | undefined;
  worked: number;
  target: number;
  isToday: boolean;
  onChange: (entry: Entry | undefined) => void;
}

const MODES: { mode: Entry['mode']; label: string }[] = [
  { mode: 'total', label: 'Total' },
  { mode: 'range', label: 'Start–End' },
  { mode: 'off', label: 'Off' },
  { mode: 'vacation', label: 'Vacation' },
];

function emptyEntry(mode: Entry['mode']): Entry | undefined {
  switch (mode) {
    case 'total':
      return undefined;
    case 'range':
      return { mode: 'range', start: '', end: '', breakMin: 0 };
    case 'off':
      return { mode: 'off', note: '' };
    case 'vacation':
      return { mode: 'vacation', note: '' };
  }
}

// Keeps the typed text locally so the field can be emptied; an empty field counts as 0.
function BreakInput({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  // Follow outside changes (e.g. sync from another device) without clobbering an empty field.
  if ((Number(draft) || 0) !== value) setDraft(String(value));

  return (
    <input
      type="number"
      min={0}
      step={5}
      className="break"
      placeholder="0"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(Math.max(0, Number(e.target.value) || 0));
      }}
    />
  );
}

/** "HH:MM" of the local clock, as a time input wants it. */
function currentTime(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

// Clicking an empty field fills in the current time: entries are usually made as work starts or ends.
function TimeInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      onClick={() => value === '' && onChange(currentTime())}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

type RangeEntry = Extract<Entry, { mode: 'range' }>;

// One grid line per period, so the columns and remove buttons line up. The break is taken
// off the whole day, so it sits below the periods together with the add button.
function RangeInputs({ date, entry, onChange }: { date: string; entry: RangeEntry; onChange: (e: Entry) => void }) {
  const extra = entry.extra ?? [];
  // Removing the last extra period drops the field, so the stored entry looks as before.
  const setExtra = (periods: Period[]) => {
    const { extra: _, ...rest } = entry;
    onChange(periods.length ? { ...rest, extra: periods } : rest);
  };
  const updateExtra = (i: number, change: Partial<Period>) =>
    setExtra(extra.map((p, j) => (j === i ? { ...p, ...change } : p)));

  return (
    <div className="ranges">
      <span className="range">
        <TimeInput label="Start" value={entry.start} onChange={(v) => onChange({ ...entry, start: v })} />
        –
        <TimeInput label="End" value={entry.end} onChange={(v) => onChange({ ...entry, end: v })} />
      </span>
      {extra.map((p, i) => (
        <span className="range" key={i}>
          <TimeInput
            label={`Start of period ${i + 2}`}
            value={p.start}
            onChange={(v) => updateExtra(i, { start: v })}
          />
          –
          <TimeInput label={`End of period ${i + 2}`} value={p.end} onChange={(v) => updateExtra(i, { end: v })} />
          <button
            type="button"
            className="remove-period"
            aria-label={`Remove period ${i + 2}`}
            title="Remove this period"
            onClick={() => setExtra(extra.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </span>
      ))}
      <span className="range-footer">
        <label>
          break
          <BreakInput value={entry.breakMin} onChange={(breakMin) => onChange({ ...entry, breakMin })} />
          min
        </label>
        {extra.length + 1 < MAX_PERIODS && (
          <button
            type="button"
            className="add-period"
            aria-label={`Add a period on ${date}`}
            title="Add another start–end period"
            onClick={() => setExtra([...extra, { start: '', end: '' }])}
          >
            + period
          </button>
        )}
      </span>
    </div>
  );
}

export function DayRow({ date, entry, worked, target, isToday, onChange }: Props) {
  const mode = entry?.mode ?? 'total';
  const dayName = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <div
      className={`day${isToday ? ' today' : ''}${target === 0 && mode !== 'off' && mode !== 'vacation' ? ' weekend' : ''}${mode === 'vacation' ? ' vacation' : ''}`}
    >
      <div className="day-name">{dayName}</div>

      <div className="mode-toggle" role="group" aria-label={`Input mode for ${date}`}>
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            // Out of the tab order so Tab goes from one day's input straight to the next.
            tabIndex={-1}
            className={m.mode === mode ? 'active' : ''}
            onClick={() => m.mode !== mode && onChange(emptyEntry(m.mode))}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="day-input">
        {mode === 'total' && (
          <DurationInput
            value={entry?.mode === 'total' ? entry.minutes : null}
            placeholder="e.g. 7:15"
            min={0}
            max={24 * 60}
            ariaLabel={`Hours worked on ${date}`}
            onChange={(minutes) => onChange(minutes === null ? undefined : { mode: 'total', minutes })}
          />
        )}
        {entry?.mode === 'range' && <RangeInputs date={date} entry={entry} onChange={onChange} />}
        {entry?.mode === 'off' && (
          <input
            type="text"
            className="note"
            placeholder="Sick, holiday…"
            value={entry.note ?? ''}
            onChange={(e) => onChange({ mode: 'off', note: e.target.value })}
          />
        )}
        {entry?.mode === 'vacation' && (
          <input
            type="text"
            className="note"
            placeholder="Note (optional)"
            aria-label={`Vacation note for ${date}`}
            value={entry.note ?? ''}
            onChange={(e) => onChange({ mode: 'vacation', note: e.target.value })}
          />
        )}
      </div>

      <div className="day-figures">
        <span className="num">{formatHM(worked)}</span>
        <span className="muted"> / {formatHM(target)}</span>
      </div>
    </div>
  );
}
