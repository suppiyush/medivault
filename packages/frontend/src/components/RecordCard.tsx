import { useNavigate } from 'react-router-dom';
import type { RecordListItem } from '../api/client';

interface Props { record: RecordListItem; }

const TYPE_META: Record<string, { label: string; dot: string; bg: string; border: string; text: string }> = {
  consultation: { label: 'Consultation',   dot: '#5B4A8C', bg: '#EDE8F5', border: '#D6CEF2', text: '#5B4A8C' },
  prescription:  { label: 'Prescription',   dot: '#1A5276', bg: '#E3EEF5', border: '#B8D9EC', text: '#1A5276' },
  lab_report:    { label: 'Lab Report',     dot: '#23795A', bg: '#E3EDE6', border: '#CDE2D2', text: '#23795A' },
  scan:          { label: 'Scan / Imaging', dot: '#A86B2A', bg: '#F4EAD6', border: '#E7D6B2', text: '#A86B2A' },
  other:         { label: 'Other',          dot: '#6B6A5E', bg: '#ECE6D6', border: '#E7E0D0', text: '#6B6A5E' },
};

const TYPE_ACCENT: Record<string, string> = {
  consultation: '#5B4A8C',
  prescription: '#1A5276',
  lab_report:   '#23795A',
  scan:         '#A86B2A',
  other:        '#A8A595',
};

export default function RecordCard({ record }: Props) {
  const navigate = useNavigate();
  const meta   = TYPE_META[record.recordType]   ?? TYPE_META.other;
  const accent = TYPE_ACCENT[record.recordType] ?? TYPE_ACCENT.other;

  const date = new Date(record.recordDate).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  return (
    <div
      onClick={() => navigate(`/records/${record.id}`)}
      style={{
        background: '#FCFAF5', border: '1px solid #E7E0D0', borderRadius: 14,
        boxShadow: '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)',
        overflow: 'hidden', cursor: 'pointer',
        transition: 'box-shadow 0.15s, transform 0.15s',
      }}
      onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 16px rgba(40,34,18,0.10),0 1px 3px rgba(40,34,18,0.06)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
      onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)'; e.currentTarget.style.transform = 'translateY(0)'; }}
    >
      {/* Accent top strip */}
      <div style={{ height: 3, background: accent }} />

      <div style={{ padding: '14px 16px' }}>
        {/* Type badge + AI badges */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: meta.bg, color: meta.text, border: `1px solid ${meta.border}` }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: meta.dot }} />
            {meta.label}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {record.hasAnalysis && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#EDE8F5', color: '#5B4A8C', border: '1px solid #D6CEF2' }}>
                <svg width="10" height="10" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M9 2.5l1.6 3.9 3.9 1.6-3.9 1.6L9 13.5 7.4 9.6 3.5 8l3.9-1.6z" /></svg>
                AI
              </span>
            )}
            {record.hasDietAdvice && !record.dietAdviceStale && (
              <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#E3EDE6', color: '#23795A', border: '1px solid #CDE2D2' }}>
                Diet
              </span>
            )}
          </div>
        </div>

        {/* Doctor name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
          <svg width="13" height="13" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round"><circle cx="9" cy="6.5" r="3" /><path d="M3 15c0-3 2.7-5 6-5s6 2 6 5" /></svg>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: '#33332B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {record.doctorName ? `Dr. ${record.doctorName}` : 'Unknown doctor'}
          </span>
        </div>

        {/* Date */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: record.fileName ? 5 : 0 }}>
          <svg width="12" height="12" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round"><rect x="2.5" y="3.5" width="13" height="12" rx="1.5" /><path d="M2.5 7h13M6 2v3M12 2v3" /></svg>
          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, color: '#A8A595' }}>{date}</span>
        </div>

        {/* Filename */}
        {record.fileName && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="12" height="12" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round"><path d="M4 2.5h6l4 4v9H4z" /><path d="M10 2.5v4h4" /></svg>
            <span style={{ fontSize: 11, color: '#A8A595', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.fileName}</span>
          </div>
        )}

        {/* Uploader attribution */}
        {record.uploadedByName && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <svg width="12" height="12" viewBox="0 0 18 18" fill="none" stroke="#A8A595" strokeWidth="1.6" strokeLinecap="round"><circle cx="9" cy="6.5" r="3" /><path d="M3 15c0-3 2.7-5 6-5s6 2 6 5" /></svg>
            <span style={{ fontSize: 11, color: '#A8A595' }}>
              Uploaded by {record.uploadedByName} · {new Date(record.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
