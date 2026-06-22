import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AuthShell from '../components/AuthShell';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail]     = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]   = useState(false);
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell brandSub="Sign in to access your health records, AI insights, and family sharing — all in one private place.">
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Welcome back</h1>
        <p style={{ margin: '4px 0 0', fontSize: 16, color: '#A8A595' }}>Sign in to your vault</p>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 5.5v4M9 12.5v.5" /></svg>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label className="label">Email address</label>
          <div style={{ position: 'relative' }}>
            <svg style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.7" strokeLinecap="round"><rect x="2" y="4" width="14" height="11" rx="1.5" /><path d="M2 7l7 5 7-5" /></svg>
            <input type="email" className="input" style={{ paddingLeft: 40 }} placeholder="you@example.com"
              value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
          </div>
        </div>

        <div>
          <label className="label">Password</label>
          <div style={{ position: 'relative' }}>
            <svg style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.7" strokeLinecap="round"><rect x="4" y="8" width="10" height="8" rx="1.5" /><path d="M6 8V5.5a3 3 0 016 0V8" /></svg>
            <input type={showPw ? 'text' : 'password'} className="input" style={{ paddingLeft: 40, paddingRight: 40 }}
              placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} required />
            <button type="button" onClick={() => setShowPw(p => !p)} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#A8A595', padding: 2 }}>
              {showPw
                ? <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 9s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" /><circle cx="9" cy="9" r="2" /><line x1="2" y1="2" x2="16" y2="16" /></svg>
                : <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 9s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" /><circle cx="9" cy="9" r="2" /></svg>
              }
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary" style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 2, width: '100%' }}>
          {loading
            ? <><span className="spinner" style={{ width: 15, height: 15, borderWidth: 2 }} />Signing in…</>
            : 'Sign in'}
        </button>
      </form>

      <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid #ECE6D6', textAlign: 'center' }}>
        <p style={{ fontSize: 16, color: '#A8A595', margin: 0 }}>
          No account?{' '}
          <Link to="/register" style={{ color: '#1B5E4B', fontWeight: 700, textDecoration: 'none' }}>Create one</Link>
        </p>
      </div>
    </AuthShell>
  );
}
