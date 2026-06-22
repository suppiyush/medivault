import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { AccessEntry, IncomingRequest, OutgoingRequest, FamilyRole, FamilyRelationship } from '../api/client';
import { importPublicKey, unwrapDEK, wrapDEK, b64ToBuf, bufToB64 } from '../crypto/crypto';

const RELATIONSHIPS: FamilyRelationship[] = ['FATHER', 'MOTHER', 'SON', 'DAUGHTER', 'BROTHER', 'SISTER', 'COUSIN', 'SPOUSE', 'OTHER'];

function relLabel(rel?: string | null): string {
  if (!rel) return '';
  return rel.charAt(0) + rel.slice(1).toLowerCase();
}
const roleLabel = (r: FamilyRole) => (r === 'FULL' ? 'Full access' : 'Read-only');

const CARD = { background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)' } as const;

function Avatar({ name, bg = '#4A4A3F', size = 40 }: { name: string; bg?: string; size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, color: '#FCFAF5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.36, fontWeight: 700, flexShrink: 0 }}>
      {name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
    </div>
  );
}

function RolePill({ role }: { role: FamilyRole }) {
  const full = role === 'FULL';
  return (
    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: full ? '#E3EDE6' : '#F2EDE0', color: full ? '#164A3B' : '#7C7B6E', border: `1px solid ${full ? '#1B5E4B' : '#E7E0D0'}` }}>
      {roleLabel(role)}
    </span>
  );
}

export default function FamilyGroup() {
  const { profile, privateKey } = useAuth();
  const navigate = useNavigate();

  const [iCanAccess, setICanAccess]   = useState<AccessEntry[]>([]);
  const [canAccessMe, setCanAccessMe] = useState<AccessEntry[]>([]);
  const [incoming, setIncoming]       = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing]       = useState<OutgoingRequest[]>([]);
  const [tab, setTab]                 = useState<'mine' | 'shared'>('mine');
  const [loading, setLoading]         = useState(true);
  const [showAdd, setShowAdd]         = useState(false);
  const [adding, setAdding]           = useState(false);
  const [addError, setAddError]       = useState('');
  const [busyId, setBusyId]           = useState<string | null>(null);
  const [openMenu, setOpenMenu]       = useState<string | null>(null);
  const [error, setError]             = useState('');
  const [success, setSuccess]         = useState('');

  async function reload() {
    const [acc, req] = await Promise.all([api.family.access(), api.family.requests()]);
    setICanAccess(acc.iCanAccess);
    setCanAccessMe(acc.canAccessMe);
    setIncoming(req.incoming);
    setOutgoing(req.outgoing);
  }

  useEffect(() => {
    setLoading(true);
    reload()
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load family'))
      .finally(() => setLoading(false));
  }, []);

  // Wrap each of my record DEKs to a recipient's public key (grant them access).
  async function shareMyRecords(recipientProfileId: string, recipientPublicKeyB64: string) {
    if (!profile || !privateKey) return;
    const recipPub = await importPublicKey(b64ToBuf(recipientPublicKeyB64));
    const recs = await api.records.list(profile.id);
    for (const r of recs) {
      try {
        const dek = await unwrapDEK(b64ToBuf(r.wrappedDek), privateKey);
        const wrapped = await wrapDEK(dek, recipPub);
        await api.records.share(r.id, recipientProfileId, bufToB64(wrapped));
      } catch { /* already shared or unreadable — skip */ }
    }
  }

  async function handleAdd(email: string, role: FamilyRole, relationship: FamilyRelationship) {
    if (!profile) return;
    setAdding(true); setAddError('');
    try {
      await api.family.request(profile.id, email, role, relationship);
      setShowAdd(false);
      setSuccess(`Access request sent to ${email}`);
      await reload();
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : 'Failed to send request');
    } finally {
      setAdding(false);
    }
  }

  async function acceptRequest(r: IncomingRequest) {
    setBusyId(r.id); setError(''); setSuccess('');
    try {
      const res = await api.family.accept(r.id);
      // I'm the grantor — share my records with the requester so they can read them.
      try { await shareMyRecords(res.granteeProfileId, res.granteePublicKey); } catch { /* best-effort */ }
      setSuccess(`${r.requester.name} can now access your records`);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to accept request');
    } finally {
      setBusyId(null);
    }
  }

  async function rejectRequest(r: IncomingRequest) {
    setBusyId(r.id); setError(''); setSuccess('');
    try { await api.family.reject(r.id); await reload(); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to reject'); }
    finally { setBusyId(null); }
  }

  async function cancelRequest(r: OutgoingRequest) {
    setBusyId(r.id); setError(''); setSuccess('');
    try { await api.family.cancel(r.id); await reload(); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to cancel'); }
    finally { setBusyId(null); }
  }

  async function revoke(grantId: string, label: string) {
    setOpenMenu(null);
    if (!window.confirm(`Remove access for ${label}? Their ability to read the shared records will be revoked.`)) return;
    setBusyId(grantId); setError(''); setSuccess('');
    try { await api.family.revoke(grantId); setSuccess('Access removed'); await reload(); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to remove'); }
    finally { setBusyId(null); }
  }

  async function changeAccess(grantId: string, role: FamilyRole) {
    setOpenMenu(null);
    setBusyId(grantId); setError(''); setSuccess('');
    try { await api.family.updateAccess(grantId, role); setSuccess(`Access changed to ${roleLabel(role)}`); await reload(); }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to update access'); }
    finally { setBusyId(null); }
  }

  if (loading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: '#A8A595' }}><span className="spinner" style={{ marginRight: 10 }} />Loading…</div>;
  }

  const TABS: { key: 'mine' | 'shared'; label: string; count: number }[] = [
    { key: 'mine', label: 'My family', count: iCanAccess.length },
    { key: 'shared', label: 'Who can access me', count: canAccessMe.length },
  ];

  return (
    <div>
      <header style={{ position: 'sticky', top: 0, zIndex: 5, background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)', borderBottom: '1px solid #E7E0D0', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Family</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#7C7B6E' }}>Request access to a relative's records — or see who can access yours</p>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <button onClick={() => { setAddError(''); setShowAdd(true); }} className="btn-primary">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="2" strokeLinecap="round"><path d="M9 4v10M4 9h10" /></svg>
            Add to family
          </button>
        </div>
      </header>

      <main style={{ padding: '22px 32px 40px', maxWidth: 760, margin: '0 auto' }}>
        {error && <div className="alert alert-error" style={{ marginBottom: 16 }}><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 6v3M9 12h.01" /></svg>{error}</div>}
        {success && <div className="alert alert-success" style={{ marginBottom: 16 }}><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="3 9 7 13 15 5" /></svg>{success}</div>}

        {/* Incoming requests — someone wants to access MY records */}
        {incoming.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <SectionLabel>REQUESTS TO ACCESS YOUR RECORDS</SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {incoming.map(r => (
                <div key={r.id} style={{ ...CARD, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14, borderColor: '#E7D6B2', background: '#FCF7EB' }}>
                  <Avatar name={r.requester.name} bg="#A86B2A" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1E1F1A' }}>{r.requester.name}</div>
                    <div style={{ fontSize: 11.5, color: '#7C7B6E' }}>wants <strong>{roleLabel(r.role).toLowerCase()}</strong> to your records{relLabel(r.relationship) ? ` · as your ${relLabel(r.relationship).toLowerCase()}` : ''}</div>
                  </div>
                  <button onClick={() => rejectRequest(r)} disabled={busyId === r.id} className="btn-secondary btn-sm">Decline</button>
                  <button onClick={() => acceptRequest(r)} disabled={busyId === r.id} className="btn-primary btn-sm">
                    {busyId === r.id ? <><span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5, borderColor: '#FCFAF5', borderTopColor: 'transparent' }} />Sharing…</> : 'Approve'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Outgoing pending requests */}
        {outgoing.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <SectionLabel>PENDING REQUESTS YOU SENT</SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {outgoing.map(r => (
                <div key={r.id} style={{ ...CARD, padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <Avatar name={r.target.name} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#1E1F1A' }}>{r.target.name}</div>
                    <div style={{ fontSize: 11.5, color: '#A8A595' }}>Awaiting their approval</div>
                  </div>
                  <button onClick={() => cancelRequest(r)} disabled={busyId === r.id} className="btn-secondary btn-sm">Cancel</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 18, borderBottom: '1px solid #E7E0D0' }}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} style={{
              padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13.5, fontWeight: tab === t.key ? 800 : 600,
              color: tab === t.key ? '#164A3B' : '#7C7B6E',
              borderBottom: `2px solid ${tab === t.key ? '#1B5E4B' : 'transparent'}`, marginBottom: -1,
            }}>{t.label} ({t.count})</button>
          ))}
        </div>

        {/* My family — people I can access */}
        {tab === 'mine' && (
          iCanAccess.length === 0
            ? <Empty text="You don't have access to anyone's records yet. Use “Add to family” to request access." />
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {iCanAccess.map(m => (
                  <div key={m.id} style={{ ...CARD, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div onClick={() => navigate(`/family/${m.id}`)} title={`Open ${m.profile.name.split(' ')[0]}'s dashboard`} style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                      <Avatar name={m.profile.name} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1E1F1A' }}>{m.profile.name}</div>
                        <div style={{ marginTop: 3, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <RolePill role={m.role} />
                          {relLabel(m.relationship) && <span style={{ fontSize: 11.5, color: '#7C7B6E' }}>{relLabel(m.relationship)}</span>}
                        </div>
                      </div>
                    </div>
                    <button onClick={() => revoke(m.id, m.profile.name)} disabled={busyId === m.id} className="btn-secondary btn-sm" style={{ color: '#c0392b' }}>Remove</button>
                    <svg onClick={() => navigate(`/family/${m.id}`)} width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.8" strokeLinecap="round" style={{ cursor: 'pointer' }}><path d="M7 5l5 4-5 4" /></svg>
                  </div>
                ))}
              </div>
        )}

        {/* Who can access me */}
        {tab === 'shared' && (
          canAccessMe.length === 0
            ? <Empty text="No one can access your records yet. When you approve a request, they'll appear here." />
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {canAccessMe.map(m => (
                  <div key={m.id} style={{ ...CARD, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                    <Avatar name={m.profile.name} bg="#1B5E4B" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1E1F1A' }}>{m.profile.name}</div>
                      <div style={{ marginTop: 3 }}><RolePill role={m.role} /></div>
                    </div>
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <button onClick={() => setOpenMenu(openMenu === m.id ? null : m.id)} disabled={busyId === m.id} aria-label="Access options"
                        style={{ width: 34, height: 34, borderRadius: 9, border: '1px solid #E7E0D0', background: '#FCFAF5', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B6A5E' }}>
                        {busyId === m.id
                          ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 1.5 }} />
                          : <svg width="16" height="16" viewBox="0 0 18 18" fill="currentColor"><circle cx="9" cy="3.5" r="1.5" /><circle cx="9" cy="9" r="1.5" /><circle cx="9" cy="14.5" r="1.5" /></svg>}
                      </button>
                      {openMenu === m.id && (
                        <>
                          <div onClick={() => setOpenMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                          <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 41, minWidth: 190, background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 12, boxShadow: '0 12px 30px -10px rgba(40,34,18,0.30)', padding: '6px 0', overflow: 'hidden' }}>
                            {m.role === 'FULL'
                              ? <MenuItem onClick={() => changeAccess(m.id, 'READ_ONLY')}>Change to Read-only</MenuItem>
                              : <MenuItem onClick={() => changeAccess(m.id, 'FULL')}>Change to Full access</MenuItem>}
                            <div style={{ height: 1, background: '#ECE6D6', margin: '6px 0' }} />
                            <MenuItem danger onClick={() => revoke(m.id, m.profile.name)}>Revoke access</MenuItem>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
        )}
      </main>

      {showAdd && <AddMemberModal onClose={() => setShowAdd(false)} onSubmit={handleAdd} busy={adding} error={addError} />}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em', color: '#A8A595', marginBottom: 10 }}>{children}</div>;
}

function Empty({ text }: { text: string }) {
  return <div style={{ ...CARD, padding: '40px 24px', textAlign: 'center', color: '#A8A595', fontSize: 13.5 }}>{text}</div>;
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: danger ? '#c0392b' : '#33332B' }}
      onMouseEnter={e => (e.currentTarget.style.background = danger ? '#FFF1F0' : '#F2EDE0')}
      onMouseLeave={e => (e.currentTarget.style.background = 'none')}
    >
      {children}
    </button>
  );
}

function AddMemberModal({
  onClose, onSubmit, busy, error,
}: {
  onClose: () => void;
  onSubmit: (email: string, role: FamilyRole, relationship: FamilyRelationship) => void;
  busy: boolean; error: string;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<FamilyRole>('READ_ONLY');
  const [relationship, setRelationship] = useState<FamilyRelationship>('FATHER');

  return (
    <div onClick={() => !busy && onClose()} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(40,34,18,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ ...CARD, width: '100%', maxWidth: 440, padding: '24px 26px 22px' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800, color: '#1E1F1A' }}>Request family access</h3>
        <p style={{ margin: '0 0 18px', fontSize: 12.5, color: '#7C7B6E', lineHeight: 1.5 }}>
          Enter the email of the person whose records you want to access. They'll get a request and can approve or decline.
        </p>

        {error && <div className="alert alert-error" style={{ marginBottom: 14 }}><svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 6v3M9 12h.01" /></svg>{error}</div>}

        <form onSubmit={e => { e.preventDefault(); onSubmit(email.trim().toLowerCase(), role, relationship); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="label">Their email address</label>
            <input className="input" type="email" placeholder="relative@example.com" value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="label">Relationship</label>
              <select className="input" value={relationship} onChange={e => setRelationship(e.target.value as FamilyRelationship)}>
                {RELATIONSHIPS.map(r => <option key={r} value={r}>{relLabel(r)}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Access I want</label>
              <select className="input" value={role} onChange={e => setRole(e.target.value as FamilyRole)}>
                <option value="READ_ONLY">Read-only</option>
                <option value="FULL">Full access</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
              {busy ? <><span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />Sending…</> : 'Send request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
