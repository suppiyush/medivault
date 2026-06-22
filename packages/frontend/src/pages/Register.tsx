import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AuthShell from '../components/AuthShell';

const COMMON_CONDITIONS = [
  'Sinus', 'Diabetes', 'Migraine', 'Joint Pain', 'Asthma',
  'Thyroid Disorder', 'Heart Disease', 'Hypertension', 'High Cholesterol', 'PCOD/PCOS', 'Other',
];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [dob, setDob]           = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const [height, setHeight]     = useState('');
  const [weight, setWeight]     = useState('');
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [otherText, setOtherText] = useState('');

  function toggleCondition(c: string) {
    setSelectedConditions(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError('Passwords do not match'); return; }
    if (password.length < 8)  { setError('Password must be at least 8 characters'); return; }
    setError(''); setLoading(true);
    try {
      // Replace the "Other" chip with the typed-in condition when provided.
      const conds = selectedConditions.flatMap(c =>
        c === 'Other' ? (otherText.trim() ? [otherText.trim()] : ['Other']) : [c],
      );
      await register({
        email, password, name,
        dob: dob || undefined,
        height: height ? Number(height) : undefined,
        weight: weight ? Number(weight) : undefined,
        conditions: conds.length ? conds : undefined,
      });
      navigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }



  /* ── Registration form ─────────────────────────────────────────────── */
  return (
    <AuthShell brandSub="Create your account to store reports, get AI insights, and share with family — privately.">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Create your account</h1>
        <p style={{ margin: '4px 0 0', fontSize: 16, color: '#A8A595' }}>Your data stays private and secure</p>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="9" cy="9" r="7" /><path d="M9 5.5v4M9 12.5v.5" /></svg>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        <div>
          <label className="label">Full name</label>
          <input className="input" type="text" placeholder="Arjun Sharma" value={name} onChange={e => setName(e.target.value)} required />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="label">Date of birth <span style={{ color: '#BCB9A8', fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(opt.)</span></label>
            <input className="input" type="date" value={dob} onChange={e => setDob(e.target.value)} />
          </div>
        </div>

        {/* Health details (optional) */}
        <div style={{ borderTop: '1px solid #ECE6D6', paddingTop: 13 }}>
          <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', color: '#A8A595', marginBottom: 10 }}>
            HEALTH DETAILS (OPTIONAL)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <label className="label">Height (cm)</label>
              <input className="input" type="number" min="0" step="0.1" placeholder="174" value={height} onChange={e => setHeight(e.target.value)} />
            </div>
            <div>
              <label className="label">Weight (kg)</label>
              <input className="input" type="number" min="0" step="0.1" placeholder="70.5" value={weight} onChange={e => setWeight(e.target.value)} />
            </div>
          </div>
          <label className="label">Common health conditions</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 4 }}>
            {COMMON_CONDITIONS.map(c => {
              const on = selectedConditions.includes(c);
              return (
                <button key={c} type="button" onClick={() => toggleCondition(c)} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 999, cursor: 'pointer',
                  fontSize: 14, fontWeight: 600, fontFamily: 'inherit',
                  background: on ? '#E3EDE6' : '#FCFAF5', color: on ? '#164A3B' : '#6B6A5E',
                  border: `1px solid ${on ? '#1B5E4B' : '#E7E0D0'}`, transition: 'all 0.12s',
                }}>
                  <span style={{ width: 13, height: 13, borderRadius: 4, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${on ? '#1B5E4B' : '#D8D0BE'}`, background: on ? '#1B5E4B' : 'transparent' }}>
                    {on && <svg width="8" height="8" viewBox="0 0 14 14" fill="none" stroke="#FCFAF5" strokeWidth="2.6" strokeLinecap="round"><polyline points="2 7 5.5 10.5 12 3.5" /></svg>}
                  </span>
                  {c}
                </button>
              );
            })}
          </div>
          {selectedConditions.includes('Other') && (
            <input className="input" style={{ marginTop: 8 }} type="text" placeholder="Specify other condition(s)…" value={otherText} onChange={e => setOtherText(e.target.value)} />
          )}
        </div>

        {/* Password + confirm, side by side to save height */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, borderTop: '1px solid #ECE6D6', paddingTop: 13 }}>
          <div>
            <label className="label">Password</label>
            <div style={{ position: 'relative' }}>
              <input className="input" style={{ paddingRight: 38 }} type={showPw ? 'text' : 'password'}
                placeholder="Min 8 chars" value={password} onChange={e => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShowPw(p => !p)} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#A8A595', padding: 2 }}>
                {showPw
                  ? <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 9s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" /><circle cx="9" cy="9" r="2" /><line x1="2" y1="2" x2="16" y2="16" /></svg>
                  : <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 9s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" /><circle cx="9" cy="9" r="2" /></svg>
                }
              </button>
            </div>
          </div>
          <div>
            <label className="label">Confirm</label>
            <input className="input" type="password" placeholder="••••••••" value={confirm} onChange={e => setConfirm(e.target.value)} required />
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary" style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 2, width: '100%' }}>
          {loading
            ? <><span className="spinner" style={{ width: 15, height: 15, borderWidth: 2 }} />Creating your account…</>
            : 'Sign up'}
        </button>
      </form>

      <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #ECE6D6', textAlign: 'center' }}>
        <p style={{ fontSize: 16, color: '#A8A595', margin: 0 }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: '#1B5E4B', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </p>
      </div>
    </AuthShell>
  );
}
