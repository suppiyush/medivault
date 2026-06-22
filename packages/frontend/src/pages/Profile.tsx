import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { ProfileDetails, Condition } from '../api/client';

const COMMON_CONDITIONS = [
  'Sinus', 'Diabetes', 'Migraine', 'Joint Pain', 'Asthma',
  'Thyroid Disorder', 'Heart Disease', 'Hypertension', 'High Cholesterol', 'PCOD/PCOS',
];

const CARD = { background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)' } as const;

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob); const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
}

function bmiInfo(h?: number | null, w?: number | null): { value: string; label: string; color: string } | null {
  if (!h || !w) return null;
  const m = h / 100;
  const bmi = w / (m * m);
  const v = bmi.toFixed(1);
  if (bmi < 18.5) return { value: v, label: 'Underweight', color: '#A86B2A' };
  if (bmi < 25)   return { value: v, label: 'Normal',      color: '#23795A' };
  if (bmi < 30)   return { value: v, label: 'Overweight',  color: '#A86B2A' };
  return { value: v, label: 'Obese', color: '#C0392B' };
}

function SectionHead({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.14em', color: '#A8A595', marginBottom: 12, textTransform: 'uppercase' }}>{children}</div>
  );
}

export default function Profile() {
  const { user, profile } = useAuth();

  const [details, setDetails]   = useState<ProfileDetails | null>(null);
  const [medical, setMedical]   = useState<Condition[]>([]);
  const [loading, setLoading]   = useState(true);
  const [editing, setEditing]   = useState(false);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  // Edit form state
  const [form, setForm] = useState({ name: '', dob: '', height: '', weight: '' });
  const [conditions, setConditions] = useState<string[]>([]);
  const [newCondition, setNewCondition] = useState('');

  useEffect(() => {
    if (!profile) return;
    Promise.all([
      api.profiles.getDetails(profile.id),
      api.profiles.listConditions(profile.id).catch(() => [] as Condition[]),
    ])
      .then(([d, m]) => { setDetails(d); setMedical(m); })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [profile]);

  function startEdit() {
    if (!details) return;
    setForm({
      name: details.name,
      dob: details.dob ? new Date(details.dob).toISOString().slice(0, 10) : '',
      height: details.height != null ? String(details.height) : '',
      weight: details.weight != null ? String(details.weight) : '',
    });
    setConditions(details.conditions);
    setNewCondition('');
    setError('');
    setEditing(true);
  }

  function toggleCondition(c: string) {
    setConditions(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]);
  }

  function addCustomCondition() {
    const c = newCondition.trim();
    if (c && !conditions.includes(c)) setConditions(prev => [...prev, c]);
    setNewCondition('');
  }

  async function save() {
    if (!profile) return;
    setSaving(true); setError('');
    try {
      const updated = await api.profiles.updateDetails(profile.id, {
        name: form.name,
        dob: form.dob || null,
        height: form.height ? Number(form.height) : null,
        weight: form.weight ? Number(form.weight) : null,
        conditions,
      });
      setDetails(updated);
      setEditing(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  const age = ageFromDob(details?.dob);
  const bmi = editing
    ? bmiInfo(form.height ? Number(form.height) : null, form.weight ? Number(form.weight) : null)
    : bmiInfo(details?.height, details?.weight);

  return (
    <div>
      <header style={{ position: 'sticky', top: 0, zIndex: 5, background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)', borderBottom: '1px solid #E7E0D0', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Profile</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#7C7B6E' }}>Your personal and health details</p>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          {!loading && !editing && (
            <button onClick={startEdit} className="btn-secondary">
              <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11.5 3.5l3 3M2.5 15.5l1-3.5 8-8 3 3-8 8z" /></svg>
              Edit
            </button>
          )}
          {editing && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setEditing(false)} className="btn-secondary">Cancel</button>
              <button onClick={save} disabled={saving} className="btn-primary">
                {saving ? <><span className="spinner" style={{ borderColor: '#FCFAF5', borderTopColor: 'transparent' }} />Saving…</> : 'Save changes'}
              </button>
            </div>
          )}
        </div>
      </header>

      <main style={{ padding: '26px 32px 40px', maxWidth: 760, margin: '0 auto' }}>
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 6v3M9 12h.01" /></svg>
            {error}
          </div>
        )}

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px 0', color: '#A8A595' }}>
            <span className="spinner" style={{ marginRight: 10 }} /><span style={{ fontSize: 13 }}>Loading profile…</span>
          </div>
        )}

        {!loading && details && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Identity card */}
            <div style={{ ...CARD, padding: '22px 24px', display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#1B5E4B', color: '#FCFAF5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, flexShrink: 0 }}>
                {initials(details.name)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {editing ? (
                  <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Full name" style={{ marginBottom: 8, maxWidth: 320 }} />
                ) : (
                  <div style={{ fontSize: 20, fontWeight: 700, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>{details.name}</div>
                )}
                <div style={{ fontSize: 13, color: '#7C7B6E', fontFamily: "'IBM Plex Mono', monospace" }}>{user?.email}</div>
                {editing ? (
                  <div style={{ marginTop: 8 }}>
                    <label className="label">Date of birth</label>
                    <input className="input" type="date" value={form.dob} onChange={e => setForm(f => ({ ...f, dob: e.target.value }))} style={{ maxWidth: 220 }} />
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: '#A8A595', marginTop: 4 }}>
                    {details.dob
                      ? `Born ${new Date(details.dob).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}${age != null ? ` · Age ${age}` : ''}`
                      : 'Date of birth not set'}
                  </div>
                )}
              </div>
            </div>

            {/* Physical details */}
            <div style={{ ...CARD, padding: '20px 24px' }}>
              <SectionHead>Physical Details</SectionHead>
              {editing ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div>
                    <label className="label">Height (cm)</label>
                    <input className="input" type="number" min="0" step="0.1" value={form.height} onChange={e => setForm(f => ({ ...f, height: e.target.value }))} placeholder="174" />
                  </div>
                  <div>
                    <label className="label">Weight (kg)</label>
                    <input className="input" type="number" min="0" step="0.1" value={form.weight} onChange={e => setForm(f => ({ ...f, weight: e.target.value }))} placeholder="70.5" />
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
                  <Metric label="Height" value={details.height != null ? `${details.height} cm` : '—'} />
                  <Metric label="Weight" value={details.weight != null ? `${details.weight} kg` : '—'} />
                </div>
              )}
              {bmi && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #F0EBDD', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 13, color: '#7C7B6E' }}>BMI</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: '#1E1F1A' }}>{bmi.value}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: '#F2EDE0', color: bmi.color, border: '1px solid #ECE6D6' }}>{bmi.label}</span>
                </div>
              )}
            </div>

            {/* Health conditions (signup) */}
            <div style={{ ...CARD, padding: '20px 24px' }}>
              <SectionHead>Health Conditions</SectionHead>
              {editing ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {COMMON_CONDITIONS.map(c => {
                      const on = conditions.includes(c);
                      return (
                        <button key={c} type="button" onClick={() => toggleCondition(c)} style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, cursor: 'pointer',
                          fontSize: 12.5, fontWeight: 600, fontFamily: 'inherit',
                          background: on ? '#E3EDE6' : '#FCFAF5', color: on ? '#164A3B' : '#6B6A5E',
                          border: `1px solid ${on ? '#1B5E4B' : '#E7E0D0'}`,
                        }}>
                          <span style={{ width: 14, height: 14, borderRadius: 4, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${on ? '#1B5E4B' : '#D8D0BE'}`, background: on ? '#1B5E4B' : 'transparent' }}>
                            {on && <svg width="9" height="9" viewBox="0 0 14 14" fill="none" stroke="#FCFAF5" strokeWidth="2.6" strokeLinecap="round"><polyline points="2 7 5.5 10.5 12 3.5" /></svg>}
                          </span>
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  {/* Custom conditions not in the common list */}
                  {conditions.filter(c => !COMMON_CONDITIONS.includes(c)).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      {conditions.filter(c => !COMMON_CONDITIONS.includes(c)).map(c => (
                        <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 999, background: '#E3EDE6', color: '#164A3B', border: '1px solid #1B5E4B', fontSize: 12.5, fontWeight: 600 }}>
                          {c}
                          <button onClick={() => toggleCondition(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#164A3B', fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <input className="input" placeholder="Add another condition…" value={newCondition}
                      onChange={e => setNewCondition(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomCondition(); } }}
                      style={{ maxWidth: 280 }} />
                    <button type="button" onClick={addCustomCondition} className="btn-secondary btn-sm">Add</button>
                  </div>
                </>
              ) : details.conditions.length === 0 ? (
                <p style={{ fontSize: 13, color: '#A8A595', margin: 0 }}>None recorded.</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {details.conditions.map(c => (
                    <span key={c} style={{ fontSize: 12.5, fontWeight: 600, padding: '4px 12px', borderRadius: 999, background: '#E3EDE6', color: '#164A3B', border: '1px solid #CDE2D2' }}>{c}</span>
                  ))}
                </div>
              )}
            </div>

            {/* Medical conditions from reports (read-only) */}
            <div style={{ ...CARD, padding: '20px 24px' }}>
              <SectionHead>Medical Conditions (from reports)</SectionHead>
              {medical.length === 0 ? (
                <p style={{ fontSize: 13, color: '#A8A595', margin: 0 }}>No conditions detected from your reports yet.</p>
              ) : (
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {medical.map(c => (
                    <li key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13.5, color: '#33332B' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: c.type === 'allergy' ? '#C0392B' : '#1A5276', flexShrink: 0 }} />
                      {c.label}{c.severity ? <span style={{ color: '#A8A595' }}> · {c.severity}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              <p style={{ fontSize: 11.5, color: '#A8A595', margin: '12px 0 0', fontStyle: 'italic' }}>These are noted from your medical reports and aren't edited here.</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.1em', color: '#A8A595', textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: '#1E1F1A' }}>{value}</div>
    </div>
  );
}
