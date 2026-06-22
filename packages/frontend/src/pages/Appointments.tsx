import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { Appointment } from '../api/client';

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const GRID_LINE = '#ECE6D6'; // light grey calendar grid lines

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
}

/* ── Calendar ───────────────────────────────────────────────────────────── */
function Calendar({
  appts, selected, onSelect, year, month, onPrev, onNext,
}: {
  appts: Appointment[];
  selected: Date | null;
  onSelect: (d: Date | null) => void;
  year: number;
  month: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const now = new Date();
  const firstDay = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((firstDay + days) / 7);

  const eventDays = new Set(
    appts
      .filter(a => { const d = new Date(a.scheduledAt); return d.getFullYear() === year && d.getMonth() === month; })
      .map(a => new Date(a.scheduledAt).getDate()),
  );

  const navBtn = { width: 30, height: 30, borderRadius: 9, background: '#FCFAF5', border: '1px solid #E7E0D0', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' } as const;

  return (
    <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '20px 22px', height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexShrink: 0 }}>
        <span style={{ fontSize: 18, fontWeight: 700, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>{MONTH_NAMES[month]} {year}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onPrev} style={navBtn} aria-label="Previous month">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#7C7B6E" strokeWidth="1.8" strokeLinecap="round"><path d="M11 5L7 9l4 4" /></svg>
          </button>
          <button onClick={onNext} style={navBtn} aria-label="Next month">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#7C7B6E" strokeWidth="1.8" strokeLinecap="round"><path d="M7 5l4 4-4 4" /></svg>
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 0, marginBottom: 8, flexShrink: 0 }}>
        {WD_LABELS.map((x, i) => (
          <div key={i} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#A8A595', fontFamily: "'IBM Plex Mono', monospace" }}>{x}</div>
        ))}
      </div>

      {/* Day grid with light grey grid lines */}
      <div style={{
        flex: 1, minHeight: 0, display: 'grid',
        gridTemplateColumns: 'repeat(7,1fr)', gridTemplateRows: `repeat(${weeks}, 1fr)`,
        borderTop: `1px solid ${GRID_LINE}`, borderLeft: `1px solid ${GRID_LINE}`,
        borderRadius: 10, overflow: 'hidden',
      }}>
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`e${i}`} style={{ borderRight: `1px solid ${GRID_LINE}`, borderBottom: `1px solid ${GRID_LINE}` }} />
        ))}
        {Array.from({ length: days }, (_, i) => i + 1).map(d => {
          const date = new Date(year, month, d);
          const hasEvent = eventDays.has(d);
          const isToday = sameDay(date, now);
          const isSel = selected != null && sameDay(date, selected);
          return (
            <div key={d} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, borderRight: `1px solid ${GRID_LINE}`, borderBottom: `1px solid ${GRID_LINE}` }}>
              <button
                onClick={() => onSelect(isSel ? null : date)}
                style={{
                  width: 'min(82%, 58px)', aspectRatio: '1 / 1', borderRadius: '50%', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 15, fontVariantNumeric: 'tabular-nums', fontFamily: 'inherit',
                  fontWeight: hasEvent || isToday ? 800 : 500,
                  background: hasEvent ? '#1B5E4B' : isSel ? '#E3EDE6' : 'transparent',
                  color: hasEvent ? '#FCFAF5' : isToday ? '#164A3B' : '#4A4A3F',
                  border: isSel && !hasEvent ? '2px solid #1B5E4B'
                    : isSel && hasEvent ? '2px solid #103A2E'
                    : isToday ? '2px solid #1B5E4B'
                    : '2px solid transparent',
                  transition: 'background 0.12s',
                }}
              >
                {d}
              </button>
            </div>
          );
        })}
        {Array.from({ length: weeks * 7 - firstDay - days }).map((_, i) => (
          <div key={`t${i}`} style={{ borderRight: `1px solid ${GRID_LINE}`, borderBottom: `1px solid ${GRID_LINE}` }} />
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #ECE6D6', flexShrink: 0 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: '#7C7B6E' }}>
          <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#1B5E4B', flexShrink: 0 }} /> Appointment
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: '#7C7B6E' }}>
          <span style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid #1B5E4B', flexShrink: 0 }} /> Today
        </span>
      </div>
    </div>
  );
}

/* ── Appointment card ───────────────────────────────────────────────────── */
function ApptCard({ a, isPast }: { a: Appointment; isPast: boolean }) {
  const d = new Date(a.scheduledAt);
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px',
      borderRadius: 12, background: isPast ? '#F6F2E9' : '#FCFAF5',
      border: `1px solid ${isPast ? '#ECE6D6' : '#E7E0D0'}`, opacity: isPast ? 0.85 : 1,
    }}>
      <div style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, background: isPast ? '#D8D0BE' : '#1B5E4B', flexShrink: 0 }} />
      <div style={{ flexShrink: 0, textAlign: 'center', width: 44 }}>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, fontWeight: 600, color: '#A8A595', textTransform: 'uppercase' }}>{d.toLocaleString('en-IN', { weekday: 'short' })}</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#4A4A3F', lineHeight: 1.1 }}>{d.getDate()}</div>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, color: '#A8A595' }}>{d.toLocaleString('en-IN', { month: 'short' }).toUpperCase()}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#33332B' }}>{a.doctorName}</div>
        {a.location && <div style={{ fontSize: 12.5, color: '#7C7B6E', marginTop: 2 }}>{a.location}</div>}
        {a.notes && <div style={{ fontSize: 12, color: '#A8A595', marginTop: 1 }}>{a.notes}</div>}
      </div>
      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, fontWeight: 600, color: '#4A4A3F' }}>{fmtTime(a.scheduledAt)}</div>
        <span style={{
          fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, marginTop: 4, display: 'inline-block',
          background: isPast ? '#ECE6D6' : '#E3EDE6', color: isPast ? '#6B6A5E' : '#23795A',
          border: `1px solid ${isPast ? '#E7E0D0' : '#CDE2D2'}`,
        }}>{isPast ? 'Past' : 'Upcoming'}</span>
      </div>
    </div>
  );
}

function Section({ title, count, tone, children }: { title: string; count: number; tone: 'green' | 'muted'; children: React.ReactNode }) {
  const c = tone === 'green'
    ? { bg: '#E3EDE6', color: '#23795A', border: '#CDE2D2' }
    : { bg: '#ECE6D6', color: '#6B6A5E', border: '#E7E0D0' };
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A' }}>{title}</span>
        <span style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: c.bg, color: c.color, border: `1px solid ${c.border}` }}>{count} event{count !== 1 ? 's' : ''}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */
export default function Appointments() {
  const { profile } = useAuth();
  const [appts, setAppts]     = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding]   = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError]     = useState('');
  const [form, setForm]       = useState({ doctorName: '', location: '', scheduledAt: '', notes: '' });

  const now = new Date();
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState<Date | null>(null);

  useEffect(() => {
    if (!profile) return;
    api.profiles.listAppointments(profile.id)
      .then(setAppts)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [profile]);

  const upcoming = appts.filter(a => new Date(a.scheduledAt) >= now).sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
  const past     = appts.filter(a => new Date(a.scheduledAt) < now).sort((a, b) => +new Date(b.scheduledAt) - +new Date(a.scheduledAt));

  const dayAppts = selected
    ? appts.filter(a => sameDay(new Date(a.scheduledAt), selected)).sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt))
    : [];

  function prevMonth() { setView(v => v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 }); }
  function nextMonth() { setView(v => v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 }); }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !form.doctorName || !form.scheduledAt) return;
    setAdding(true); setError('');
    try {
      const appt = await api.profiles.addAppointment(profile.id, {
        doctorName:  form.doctorName,
        location:    form.location || undefined,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        notes:       form.notes || undefined,
      });
      setAppts(prev => [appt, ...prev]);
      setForm({ doctorName: '', location: '', scheduledAt: '', notes: '' });
      setShowForm(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add appointment');
    } finally {
      setAdding(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header style={{ flexShrink: 0, background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)', borderBottom: '1px solid #E7E0D0', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Appointments</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#7C7B6E' }}>{upcoming.length} upcoming · {past.length} past</p>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <button onClick={() => setShowForm(v => !v)} className="btn-primary">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="2" strokeLinecap="round"><path d="M9 4v10M4 9h10" /></svg>
            Add appointment
          </button>
        </div>
      </header>

      <main style={{ flex: 1, minHeight: 0, padding: '20px 32px 24px', display: 'flex', flexDirection: 'column', gap: 20, overflow: 'hidden' }}>

        {/* Add form */}
        {showForm && (
          <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '20px 24px' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 800, color: '#1E1F1A' }}>Schedule appointment</h3>
            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 6v3M9 12h.01" /></svg>{error}</div>}
            <form onSubmit={handleAdd} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
              <div>
                <label className="label">Doctor / Lab *</label>
                <input className="input" required placeholder="Dr. Meera Patel" value={form.doctorName} onChange={e => setForm(f => ({ ...f, doctorName: e.target.value }))} />
              </div>
              <div>
                <label className="label">Date & Time *</label>
                <input className="input" type="datetime-local" required value={form.scheduledAt} onChange={e => setForm(f => ({ ...f, scheduledAt: e.target.value }))} />
              </div>
              <div>
                <label className="label">Location</label>
                <input className="input" placeholder="Apollo Clinic, Pune" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
              </div>
              <div>
                <label className="label">Notes</label>
                <input className="input" placeholder="Follow-up, fasting required, etc." value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
                <button type="submit" className="btn-primary" disabled={adding} style={{ flex: 1, justifyContent: 'center' }}>
                  {adding ? <><span className="spinner" style={{ borderColor: '#FCFAF5', borderTopColor: 'transparent' }} />Saving…</> : 'Save appointment'}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
              </div>
            </form>
          </div>
        )}

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px 0', color: '#A8A595' }}>
            <span className="spinner" style={{ marginRight: 10 }} /><span style={{ fontSize: 13 }}>Loading appointments…</span>
          </div>
        )}

        {!loading && (
          <div className="appt-grid" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'stretch' }}>
            {/* Calendar */}
            <Calendar
              appts={appts}
              selected={selected}
              onSelect={setSelected}
              year={view.year}
              month={view.month}
              onPrev={prevMonth}
              onNext={nextMonth}
            />

            {/* Right panel */}
            <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 22, height: '100%', minHeight: 0, overflowY: 'auto' }}>
              {selected ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#1E1F1A' }}>
                      {selected.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
                    </span>
                    <button onClick={() => setSelected(null)} style={{ fontSize: 11.5, fontWeight: 700, color: '#1B5E4B', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Clear</button>
                  </div>
                  {dayAppts.length === 0
                    ? <div style={{ padding: '16px 0', fontSize: 13, color: '#A8A595', textAlign: 'center' }}>No appointments on this day.</div>
                    : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{dayAppts.map(a => <ApptCard key={a.id} a={a} isPast={new Date(a.scheduledAt) < now} />)}</div>
                  }
                </div>
              ) : (
                <>
                  <Section title="Upcoming" count={upcoming.length} tone="green">
                    {upcoming.length === 0
                      ? <div style={{ padding: '16px 0', fontSize: 13, color: '#A8A595', textAlign: 'center' }}>No upcoming appointments. Add one above.</div>
                      : upcoming.map(a => <ApptCard key={a.id} a={a} isPast={false} />)}
                  </Section>

                  {past.length > 0 && (
                    <div style={{ paddingTop: 18, borderTop: '1px solid #ECE6D6' }}>
                      <Section title="Past" count={past.length} tone="muted">
                        <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {past.map(a => <ApptCard key={a.id} a={a} isPast={true} />)}
                        </div>
                      </Section>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </main>

      <style>{`@media (max-width: 860px) { .appt-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
