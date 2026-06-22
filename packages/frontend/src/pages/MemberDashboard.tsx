import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api, ApiError } from '../api/client';
import type { AccessEntry, Condition, VitalReading, RecordListItem, EmergencyCard } from '../api/client';
import { b64ToBuf, unwrapDEK, decryptText } from '../crypto/crypto';

type Tab = 'health' | 'reports' | 'emergency';

const TYPE_LABEL: Record<string, string> = {
  lab_report: 'Lab Report', consultation: 'Consultation', prescription: 'Prescription',
  scan: 'Scan / Imaging', other: 'Other',
};

const METRIC_LABEL: Record<string, string> = {
  systolic: 'Systolic BP', diastolic: 'Diastolic BP', glucose: 'Glucose', ldl: 'LDL',
  hdl: 'HDL', totalChol: 'Total Cholesterol', weight: 'Weight', hemoglobin: 'Hemoglobin', height: 'Height',
};

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob); const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
}

const CARD = { background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)' } as const;

export default function MemberDashboard() {
  const { grantId } = useParams<{ grantId: string }>();
  const { privateKey } = useAuth();
  const navigate = useNavigate();

  const [member, setMember]   = useState<AccessEntry | null>(null);
  const [tab, setTab]         = useState<Tab>('health');
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  const [conditions, setConditions] = useState<Condition[]>([]);
  const [vitals, setVitals]         = useState<VitalReading[]>([]);
  const [reports, setReports]       = useState<RecordListItem[]>([]);
  const [emergency, setEmergency]   = useState<EmergencyCard | null>(null);
  const [emergencyMissing, setEmergencyMissing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const isFull = member?.role === 'FULL';
  const targetId = member?.profile.id;

  useEffect(() => {
    if (!grantId) return;
    setLoading(true);
    api.family.getAccess(grantId)
      .then(async m => {
        setMember(m);
        const pid = m.profile.id;
        const [conds, vits, recs] = await Promise.all([
          api.profiles.listConditions(pid).catch(() => [] as Condition[]),
          api.profiles.listVitals(pid).catch(() => [] as VitalReading[]),
          api.records.sharedBy(pid).catch(() => [] as RecordListItem[]),
        ]);
        setConditions(conds); setVitals(vits); setReports(recs);
        try { setEmergency(await api.emergency.get(pid)); }
        catch (err) { if (err instanceof ApiError && err.status === 404) setEmergencyMissing(true); }
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load member'))
      .finally(() => setLoading(false));
  }, [grantId]);

  // Latest reading per metric
  const latestVitals = (() => {
    const map = new Map<string, VitalReading>();
    for (const v of vitals) {
      const cur = map.get(v.metric);
      if (!cur || new Date(v.date) > new Date(cur.date)) map.set(v.metric, v);
    }
    return Array.from(map.values());
  })();

  async function regenerateEmergency() {
    if (!targetId || !privateKey) return;
    setRegenerating(true); setError('');
    try {
      const parts: string[] = [];
      for (const r of reports) {
        if (!r.hasAnalysis) continue;
        try {
          const dek = await unwrapDEK(b64ToBuf(r.wrappedDek), privateKey);
          const enc = await api.records.getSummary(r.id);
          const iv  = new Uint8Array(b64ToBuf(enc.iv));
          parts.push(`${r.fileName ?? r.recordType}:\n${await decryptText(b64ToBuf(enc.encryptedPatientSummary), iv, dek)}`);
        } catch { /* skip */ }
      }
      const updated = await api.emergency.generate(targetId, parts.join('\n\n'));
      setEmergency(updated); setEmergencyMissing(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Regeneration failed — is Ollama running?');
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: '#A8A595' }}><span className="spinner" style={{ marginRight: 10 }} />Loading…</div>;
  }
  if (error || !member) {
    return (
      <div style={{ padding: '40px 32px', textAlign: 'center', color: '#A8A595' }}>
        <p>{error || 'Member not found.'}</p>
        <button onClick={() => navigate('/family')} className="btn-secondary" style={{ marginTop: 12 }}>Back to Family</button>
      </div>
    );
  }

  const name = member.profile.name;
  const age = ageFromDob(member.profile.dob);
  const TABS: { key: Tab; label: string }[] = [
    { key: 'health', label: 'Health Overview' },
    { key: 'reports', label: 'Reports' },
    { key: 'emergency', label: 'Emergency Card' },
  ];

  return (
    <div>
      <header style={{ position: 'sticky', top: 0, zIndex: 5, background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)', borderBottom: '1px solid #E7E0D0', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <button onClick={() => navigate('/family')} style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 9, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="#7C7B6E" strokeWidth="1.8" strokeLinecap="round"><path d="M11 5L7 9l4 4" /></svg>
        </button>
        <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#4A4A3F', color: '#FCFAF5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, flexShrink: 0 }}>
          {name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>{name}</h1>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#7C7B6E' }}>
            {age != null ? `Age ${age} · ` : ''}{member.role === 'FULL' ? 'Full access' : 'Read-only access'}
          </p>
        </div>
      </header>

      <main style={{ padding: '20px 32px 40px', maxWidth: 860, margin: '0 auto' }}>
        {error && <div className="alert alert-error" style={{ marginBottom: 16 }}><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="9" cy="9" r="7" /><path d="M9 6v3M9 12h.01" /></svg>{error}</div>}

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 22, borderBottom: '1px solid #E7E0D0' }}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} style={{
              padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13.5, fontWeight: tab === t.key ? 800 : 600,
              color: tab === t.key ? '#164A3B' : '#7C7B6E',
              borderBottom: `2px solid ${tab === t.key ? '#1B5E4B' : 'transparent'}`, marginBottom: -1,
            }}>{t.label}</button>
          ))}
        </div>

        {/* Health Overview */}
        {tab === 'health' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ ...CARD, padding: '20px 24px' }}>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.14em', color: '#A8A595', marginBottom: 14 }}>CONDITIONS & ALLERGIES</div>
              {conditions.length === 0
                ? <p style={{ fontSize: 13, color: '#A8A595', margin: 0 }}>None recorded.</p>
                : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {conditions.map(c => (
                      <span key={c.id} style={{ fontSize: 12, fontWeight: 600, padding: '4px 11px', borderRadius: 999, background: c.type === 'allergy' ? '#FFF1F0' : '#E3EEF5', color: c.type === 'allergy' ? '#c0392b' : '#1A5276', border: `1px solid ${c.type === 'allergy' ? '#FFCDD2' : '#B8D9EC'}` }}>
                        {c.label}{c.severity ? ` · ${c.severity}` : ''}
                      </span>
                    ))}
                  </div>}
            </div>
            <div style={{ ...CARD, padding: '20px 24px' }}>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.14em', color: '#A8A595', marginBottom: 14 }}>LATEST VITALS</div>
              {latestVitals.length === 0
                ? <p style={{ fontSize: 13, color: '#A8A595', margin: 0 }}>No vitals recorded.</p>
                : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 14 }}>
                    {latestVitals.map(v => (
                      <div key={v.metric}>
                        <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.08em', color: '#A8A595', textTransform: 'uppercase', marginBottom: 3 }}>{METRIC_LABEL[v.metric] ?? v.metric}</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: '#1E1F1A' }}>{v.value}<span style={{ fontSize: 11, fontWeight: 600, color: '#A8A595' }}> {v.unit}</span></div>
                      </div>
                    ))}
                  </div>}
            </div>
          </div>
        )}

        {/* Reports */}
        {tab === 'reports' && (
          <div style={{ ...CARD, overflow: 'hidden' }}>
            <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: reports.length ? '1px solid #F0EBDD' : 'none' }}>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#1E1F1A' }}>{name.split(' ')[0]}'s reports</span>
              {isFull && (
                <button onClick={() => navigate(`/upload?profileId=${targetId}`)} className="btn-primary btn-sm">
                  <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12V3M5.5 6.5L9 3l3.5 3.5M3.5 14.5h11" /></svg>
                  Upload report
                </button>
              )}
            </div>
            {reports.length === 0
              ? <div style={{ padding: '40px 20px', textAlign: 'center', color: '#A8A595', fontSize: 13 }}>No reports shared with you yet.</div>
              : reports.map(r => (
                  <div key={r.id} onClick={() => navigate(`/records/${r.id}`)}
                    style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 20px', borderTop: '1px solid #F0EBDD', cursor: 'pointer' }}
                    onMouseEnter={e => (e.currentTarget.style.background = '#F8F5EE')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: '#E3EDE6', border: '1px solid #CDE2D2', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="#164A3B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2.5h6l4 4v9H4z" /><path d="M10 2.5v4h4" /></svg>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#33332B' }}>{r.fileName?.replace(/\.[^.]+$/, '').replace(/_/g, ' ') ?? TYPE_LABEL[r.recordType] ?? r.recordType}</div>
                      <div style={{ fontSize: 11.5, color: '#A8A595' }}>{TYPE_LABEL[r.recordType] ?? r.recordType}{r.doctorName ? ` · ${r.doctorName}` : ''}</div>
                    </div>
                    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: '#A8A595', flexShrink: 0 }}>{new Date(r.recordDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()}</span>
                    <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.7" strokeLinecap="round"><path d="M7 5l5 4-5 4" /></svg>
                  </div>
                ))}
          </div>
        )}

        {/* Emergency Card */}
        {tab === 'emergency' && (
          <div>
            {isFull && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
                <button onClick={regenerateEmergency} disabled={regenerating} className="btn-secondary btn-sm">
                  {regenerating ? <><span className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5 }} />Generating…</> : 'Regenerate card'}
                </button>
              </div>
            )}
            {emergencyMissing && !emergency
              ? <div style={{ ...CARD, padding: '40px 24px', textAlign: 'center', color: '#A8A595', fontSize: 13.5 }}>No emergency card for this member yet.{isFull ? ' Use “Regenerate card” to create one.' : ''}</div>
              : emergency && (
                <div style={{ ...CARD, padding: '22px 24px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 14, paddingBottom: 18, borderBottom: '1px solid #F0EBDD' }}>
                    <Demo label="Patient" value={emergency.patientName} />
                    <Demo label="Blood Group" value={emergency.bloodGroup || '—'} />
                    <Demo label="Age" value={age != null ? `${age} yrs` : '—'} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 20, padding: '18px 0' }}>
                    <List title="Conditions" items={emergency.conditions} />
                    <List title="Medications" items={emergency.medications} />
                    <List title="Allergies" items={emergency.allergies} />
                  </div>
                  <div style={{ paddingTop: 16, borderTop: '1px solid #F0EBDD' }}>
                    <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 700, letterSpacing: '0.1em', color: '#7C7B6E', textTransform: 'uppercase', marginBottom: 8 }}>Clinical Summary</div>
                    <p style={{ margin: 0, fontSize: 13.5, color: '#33332B', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{emergency.summary}</p>
                  </div>
                </div>
              )}
          </div>
        )}
      </main>
    </div>
  );
}

function Demo({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 600, letterSpacing: '0.1em', color: '#A8A595', textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, color: '#1E1F1A' }}>{value}</div>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5, fontWeight: 700, letterSpacing: '0.1em', color: '#7C7B6E', textTransform: 'uppercase', marginBottom: 8 }}>{title}</div>
      {items.length === 0
        ? <span style={{ fontSize: 12.5, color: '#A8A595' }}>None</span>
        : <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {items.map((x, i) => <li key={i} style={{ display: 'flex', gap: 8, fontSize: 13, color: '#33332B' }}><span style={{ color: '#1B5E4B', fontWeight: 800 }}>•</span>{x}</li>)}
          </ul>}
    </div>
  );
}
