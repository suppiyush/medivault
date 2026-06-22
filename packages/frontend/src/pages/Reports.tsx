import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { RecordListItem } from '../api/client';

const RECORD_TYPES = [
  { value: 'all',          label: 'All types' },
  { value: 'consultation', label: 'Consultation' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'lab_report',   label: 'Lab Report' },
  { value: 'scan',         label: 'Scan / Imaging' },
  { value: 'other',        label: 'Other' },
];

const TYPE_LABEL: Record<string, string> = {
  lab_report: 'Lab Report', consultation: 'Consultation', prescription: 'Prescription',
  scan: 'Scan / Imaging', other: 'Other',
};

const TYPE_COLOR: Record<string, { bg: string; color: string; border: string }> = {
  lab_report:   { bg: '#E3EDE6', color: '#164A3B', border: '#CDE2D2' },
  consultation: { bg: '#EDE8F5', color: '#5B4A8C', border: '#D6CEF2' },
  prescription: { bg: '#E3EEF5', color: '#1A5276', border: '#B8D9EC' },
  scan:         { bg: '#F4EAD6', color: '#A86B2A', border: '#E7D6B2' },
  other:        { bg: '#ECE6D6', color: '#6B6A5E', border: '#E7E0D0' },
};

function AiBadge({ label, tone }: { label: string; tone: 'green' | 'violet' }) {
  const c = tone === 'green'
    ? { bg: '#E3EDE6', color: '#164A3B', border: '#CDE2D2' }
    : { bg: '#EDE8F5', color: '#5B4A8C', border: '#D6CEF2' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: c.bg, color: c.color, border: `1px solid ${c.border}` }}>
      <svg width="10" height="10" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2.5l1.6 3.9 3.9 1.6-3.9 1.6L9 13.5 7.4 9.6 3.5 8l3.9-1.6z" /></svg>
      {label}
    </span>
  );
}

function RecordRow({ r, onClick }: { r: RecordListItem; onClick: () => void }) {
  const tc = TYPE_COLOR[r.recordType] ?? TYPE_COLOR.other;
  const date = new Date(r.recordDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const title = r.title?.trim()
    || r.fileName?.replace(/\.[^.]+$/, '').replace(/_/g, ' ')
    || r.doctorName
    || (TYPE_LABEL[r.recordType] ?? r.recordType);

  return (
    <div
      onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 20px', borderTop: '1px solid #F0EBDD', cursor: 'pointer', transition: 'background 0.12s' }}
      onMouseEnter={e => (e.currentTarget.style.background = '#F8F5EE')}
      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
    >
      {/* Type badge */}
      <div style={{ flexShrink: 0, width: 38, height: 38, borderRadius: 10, background: tc.bg, border: `1px solid ${tc.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke={tc.color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 2.5h6l4 4v9H4z" /><path d="M10 2.5v4h4M6.5 10h5M6.5 12.5h5" />
        </svg>
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: '#33332B' }}>{title}</span>
          <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: tc.bg, color: tc.color, border: `1px solid ${tc.border}` }}>{TYPE_LABEL[r.recordType] ?? r.recordType}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 3, flexWrap: 'wrap' }}>
          {r.doctorName && <span style={{ fontSize: 12, color: '#7C7B6E' }}>{r.doctorName}</span>}
          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: '#A8A595' }}>{date}</span>
        </div>
        {r.uploadedByName && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
            <svg width="11" height="11" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round"><circle cx="9" cy="6.5" r="3" /><path d="M3 15c0-3 2.7-5 6-5s6 2 6 5" /></svg>
            <span style={{ fontSize: 11, color: '#A8A595' }}>
              Uploaded by {r.uploadedByName} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
          </div>
        )}
      </div>

      {/* AI badges + chevron */}
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
        {r.hasAnalysis && <AiBadge label="Analyzed" tone="violet" />}
        {r.hasDietAdvice && <AiBadge label="Diet advice" tone="green" />}
        <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.7" strokeLinecap="round"><path d="M7 5l5 4-5 4" /></svg>
      </div>
    </div>
  );
}

export default function Reports() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [records, setRecords]   = useState<RecordListItem[]>([]);
  const [filtered, setFiltered] = useState<RecordListItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch]     = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo]     = useState('');

  useEffect(() => {
    if (!profile) return;
    api.records.list(profile.id)
      .then(r => { setRecords(r); setFiltered(r); })
      .finally(() => setLoading(false));
  }, [profile]);

  useEffect(() => {
    let r = records;
    if (typeFilter !== 'all') r = r.filter(x => x.recordType === typeFilter);
    if (search) {
      const q = search.toLowerCase();
      r = r.filter(x =>
        x.title?.toLowerCase().includes(q) ||
        x.doctorName?.toLowerCase().includes(q) ||
        x.recordType.replace('_', ' ').includes(q) ||
        x.fileName?.toLowerCase().includes(q)
      );
    }
    if (dateFrom) { const from = new Date(dateFrom); r = r.filter(x => new Date(x.recordDate) >= from); }
    if (dateTo)   { const to = new Date(dateTo + 'T23:59:59'); r = r.filter(x => new Date(x.recordDate) <= to); }
    setFiltered(r);
  }, [typeFilter, search, dateFrom, dateTo, records]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Top bar */}
      <header style={{ position: 'sticky', top: 0, zIndex: 5, background: 'rgba(233,227,214,0.82)', backdropFilter: 'blur(8px)', borderBottom: '1px solid #E7E0D0', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: '#1E1F1A', fontFamily: "'Newsreader', serif" }}>Reports</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#7C7B6E' }}>All lab reports and medical documents</p>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => navigate('/upload')} className="btn-primary">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#FCFAF5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12V3M5.5 6.5L9 3l3.5 3.5M3.5 14.5h11" /></svg>
            Upload report
          </button>
        </div>
      </header>

      <main style={{ padding: '26px 32px 40px' }}>
        {/* Filters */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <svg style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.8" strokeLinecap="round"><circle cx="8" cy="8" r="5.5" /><path d="M12.5 12.5L16 16" /></svg>
            <input className="input" style={{ paddingLeft: 38 }} placeholder="Search records…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div style={{ position: 'relative' }}>
            <svg style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 5h12M5 9h8M7 13h4" /></svg>
            <select className="select" style={{ paddingLeft: 38, paddingRight: 32, minWidth: 160 }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              {RECORD_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#A8A595', fontFamily: "'IBM Plex Mono', monospace" }}>FROM</span>
            <input className="input" type="date" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} style={{ width: 150 }} />
            <span style={{ fontSize: 11, fontWeight: 600, color: '#A8A595', fontFamily: "'IBM Plex Mono', monospace" }}>TO</span>
            <input className="input" type="date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} style={{ width: 150 }} />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="btn-ghost btn-sm" title="Clear dates" style={{ padding: '6px 10px' }}>×</button>
            )}
          </div>
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px 0', color: '#A8A595' }}>
            <span className="spinner" style={{ marginRight: 10 }} /><span style={{ fontSize: 13 }}>Loading records…</span>
          </div>
        )}

        {!loading && records.length === 0 && (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ width: 52, height: 52, borderRadius: 14, background: '#F2EDE0', border: '1px solid #ECE6D6', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="24" height="24" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2.5h6l4 4v9H4z" /><path d="M10 2.5v4h4M6.5 10h5M6.5 12.5h5" /></svg>
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: '#4A4A3F' }}>No records yet</h3>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: '#A8A595' }}>Upload your first medical document to get started.</p>
            <button onClick={() => navigate('/upload')} className="btn-primary">Upload your first record</button>
          </div>
        )}

        {!loading && records.length > 0 && filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '48px 0' }}>
            <p style={{ fontSize: 13.5, color: '#A8A595', margin: '0 0 12px' }}>No records match your filter.</p>
            <button onClick={() => { setSearch(''); setTypeFilter('all'); setDateFrom(''); setDateTo(''); }} className="btn-ghost">Clear filters</button>
          </div>
        )}

        {!loading && filtered.length > 0 && (
          <>
            <p style={{ fontSize: 12, color: '#A8A595', marginBottom: 16, fontFamily: "'IBM Plex Mono', monospace" }}>
              Showing {filtered.length} of {records.length} record{records.length !== 1 ? 's' : ''}
            </p>
            <div style={{ background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 16, boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)', overflow: 'hidden' }}>
              {filtered.map(r => <RecordRow key={r.id} r={r} onClick={() => navigate(`/records/${r.id}`)} />)}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
