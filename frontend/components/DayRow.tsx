import { useState } from 'react';
import { MAX_PERIODS, type Entry, type Part, type Period } from '../../shared/types';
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

/** Later time inputs can only be entered as a total or as start–end. */
const PART_MODES = MODES.slice(0, 2) as { mode: 'total' | 'range'; label: string }[];

type TimedEntry = Extract<Entry, { mode: 'total' | 'range' }>;

const extraOf = (entry: Entry | undefined): Part[] =>
  entry?.mode === 'total' || entry?.mode === 'range' ? (entry.extra ?? []) : [];

const emptyPart = (mode: Part['mode']): Part =>
  mode === 'total' ? { mode: 'total', minutes: null } : { mode: 'range', start: '', end: '' };

/**
 * Drops what an emptied day leaves behind, so the stored entry looks as before:
 * no `extra` without later inputs, and no entry for a lone empty total.
 */
function tidy(entry: TimedEntry): Entry | undefined {
  const { extra, ...first } = entry;
  if (extra?.length) return entry;
  if (first.mode === 'total' && first.minutes === null) return undefined;
  return first;
}

/** A new, empty first input of the given mode; any later inputs stay. */
function switchMode(mode: Entry['mode'], entry: Entry | undefined): Entry | undefined {
  const extra = extraOf(entry);
  switch (mode) {
    case 'total':
      return tidy({ mode: 'total', minutes: null, extra });
    case 'range':
      return tidy({ mode: 'range', start: '', end: '', breakMin: 0, extra });
    case 'off':
      return { mode: 'off', note: '' };
    case 'vacation':
      return { mode: 'vacation', note: '' };
  }
}

function ModeToggle<M extends string>({
  label,
  modes,
  mode,
  onChange,
}: {
  label: string;
  modes: { mode: M; label: string }[];
  mode: M;
  onChange: (mode: M) => void;
}) {
  return (
    <div className="mode-toggle" role="group" aria-label={label}>
      {modes.map((m) => (
        <button
          key={m.mode}
          type="button"
          // Out of the tab order so Tab goes from one day's input straight to the next.
          tabIndex={-1}
          className={m.mode === mode ? 'active' : ''}
          onClick={() => m.mode !== mode && onChange(m.mode)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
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
function TimeInput({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <input
      type="time"
      aria-label={label}
      className={className}
      value={value}
      onClick={() => value === '' && onChange(currentTime())}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

const HOURS_MAX = 24 * 60;

/** A period that has started but not ended yet (work still going on) gets a light highlight. */
const openClass = (p: Period) => (p.start && !p.end ? 'open' : undefined);

// One line of the day's grid per time input, so the mode toggles, fields and remove buttons
// line up; the first input's toggle is the day's own. The break is taken off the whole day,
// so it sits below the inputs together with the add button.
function TimeInputs({
  date,
  entry,
  onChange,
}: {
  date: string;
  entry: TimedEntry | undefined;
  onChange: (e: Entry | undefined) => void;
}) {
  const first: TimedEntry = entry ?? { mode: 'total', minutes: null };
  const extra = first.extra ?? [];
  const set = (e: TimedEntry) => onChange(tidy(e));
  const setExtra = (parts: Part[]) => set({ ...first, extra: parts });
  const setPart = (i: number, part: Part) => setExtra(extra.map((p, j) => (j === i ? part : p)));

  return (
    <div className="time-inputs">
      <span className="time-input">
        <span className="time-fields">
          {first.mode === 'total' ? (
            <DurationInput
              value={first.minutes}
              placeholder="e.g. 7:15"
              min={0}
              max={HOURS_MAX}
              ariaLabel={`Hours worked on ${date}`}
              onChange={(minutes) => set({ ...first, minutes })}
            />
          ) : (
            <>
              <TimeInput
                label="Start"
                value={first.start}
                className={openClass(first)}
                onChange={(v) => set({ ...first, start: v })}
              />
              –
              <TimeInput
                label="End"
                value={first.end}
                className={openClass(first)}
                onChange={(v) => set({ ...first, end: v })}
              />
            </>
          )}
        </span>
      </span>
      {extra.map((p, i) => {
        const n = i + 2;
        return (
          <span className="time-input" key={i}>
            <ModeToggle
              label={`Mode of input ${n} on ${date}`}
              modes={PART_MODES}
              mode={p.mode === 'total' ? 'total' : 'range'}
              onChange={(mode) => setPart(i, emptyPart(mode))}
            />
            <span className="time-fields">
              {p.mode === 'total' ? (
                <DurationInput
                  value={p.minutes}
                  placeholder="e.g. 1:30"
                  min={0}
                  max={HOURS_MAX}
                  ariaLabel={`Hours of input ${n}`}
                  onChange={(minutes) => setPart(i, { mode: 'total', minutes })}
                />
              ) : (
                <>
                  <TimeInput
                    label={`Start of input ${n}`}
                    value={p.start}
                    className={openClass(p)}
                    onChange={(v) => setPart(i, { ...p, start: v })}
                  />
                  –
                  <TimeInput
                    label={`End of input ${n}`}
                    value={p.end}
                    className={openClass(p)}
                    onChange={(v) => setPart(i, { ...p, end: v })}
                  />
                </>
              )}
            </span>
            <button
              type="button"
              className="remove-input"
              aria-label={`Remove input ${n}`}
              title="Remove this time input"
              onClick={() => setExtra(extra.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </span>
        );
      })}
      <span className="time-inputs-footer">
        {first.mode === 'range' && (
          <label>
            break
            <BreakInput value={first.breakMin} onChange={(breakMin) => set({ ...first, breakMin })} />
            min
          </label>
        )}
        {extra.length + 1 < MAX_PERIODS && (
          <button
            type="button"
            className="add-input"
            // Like the mode buttons, out of the tab order so Tab goes on to the next day.
            tabIndex={-1}
            aria-label={`Add a time input on ${date}`}
            title="Add another time input, e.g. after resuming work"
            // A new input starts in the mode of the one before it.
            onClick={() =>
              setExtra([...extra, emptyPart((extra.at(-1) ?? first).mode === 'total' ? 'total' : 'range')])
            }
          >
            + input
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

      {/* The inputs and their figures wrap below the name together when they don't fit beside it. */}
      <div className="day-main">
        {/* The day's mode toggle shares a grid with any later inputs, so their toggles line up under it. */}
        <div className="day-input">
          <ModeToggle
            label={`Input mode for ${date}`}
            modes={MODES}
            mode={mode}
            onChange={(m) => onChange(switchMode(m, entry))}
          />
          {(mode === 'total' || mode === 'range') && (
            <TimeInputs date={date} entry={entry as TimedEntry | undefined} onChange={onChange} />
          )}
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
    </div>
  );
}
