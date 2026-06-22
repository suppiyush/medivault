import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Eye, Brain, Salad, Stethoscope, Calendar,
  FileText, AlertCircle, Loader2, CheckCircle, User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import type { RecordDetail as RD } from '../api/client';
import { b64ToBuf, unwrapDEK, decryptFile, decryptText, exportDEKRaw, bufToB64 } from '../crypto/crypto';

type Tab = 'file' | 'doctor' | 'patient';

const TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  consultation: { label: 'Consultation',   badgeClass: 'badge-consultation' },
  prescription:  { label: 'Prescription',   badgeClass: 'badge-prescription' },
  lab_report:    { label: 'Lab Report',     badgeClass: 'badge-lab_report' },
  scan:          { label: 'Scan / Imaging', badgeClass: 'badge-scan' },
  other:         { label: 'Other',          badgeClass: 'badge-other' },
};

export default function RecordDetail() {
  const { id } = useParams<{ id: string }>();
  const { privateKey } = useAuth();
  const navigate = useNavigate();

  const [record, setRecord] = useState<RD | null>(null);
  const [tab, setTab] = useState<Tab>('file');
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileMime, setFileMime] = useState('application/octet-stream');
  const [doctorSummary, setDoctorSummary] = useState('');
  const [patientSummary, setPatientSummary] = useState('');
  const [decrypting, setDecrypting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    api.records.get(id).then(setRecord).catch(() => navigate('/dashboard'));
  }, [id, navigate]);

  async function getDek(r: RD) {
    if (!privateKey) throw new Error('Private key not available');
    return unwrapDEK(b64ToBuf(r.wrappedDek), privateKey);
  }

  async function handleDecrypt() {
    if (!record) return;
    setDecrypting(true); setError('');
    try {
      const dek = await getDek(record);
      const cipher = await api.records.downloadCiphertext(record.id);
      const iv = new Uint8Array(b64ToBuf(record.iv));
      const plain = await decryptFile(cipher, iv, dek);

      const name = record.fileName ?? '';
      const mime = name.endsWith('.pdf') ? 'application/pdf'
        : /\.(png|jpg|jpeg|gif|webp)/i.test(name) ? `image/${name.split('.').pop()!.replace('jpg', 'jpeg')}`
        : 'application/octet-stream';

      setFileMime(mime);
      setFileUrl(URL.createObjectURL(new Blob([plain], { type: mime })));
      setTab('file');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Decryption failed');
    } finally { setDecrypting(false); }
  }

  async function handleAnalyze() {
    if (!record) return;
    setAnalyzing(true); setError('');
    try {
      const dek = await getDek(record);
      const rawDek = await exportDEKRaw(dek);
      const enc = await api.records.analyze(record.id, bufToB64(rawDek));

      const freshDek = await getDek(record);
      const iv = new Uint8Array(b64ToBuf(enc.iv));
      const [doc, pat] = await Promise.all([
        decryptText(b64ToBuf(enc.encryptedDoctorSummary), iv, freshDek),
        decryptText(b64ToBuf(enc.encryptedPatientSummary), iv, freshDek),
      ]);
      setDoctorSummary(doc);
      setPatientSummary(pat);
      setRecord(prev => prev ? { ...prev, hasAnalysis: true } : prev);
      setTab('patient');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Analysis failed');
    } finally { setAnalyzing(false); }
  }

  async function loadExistingSummary() {
    if (!record?.hasAnalysis) return;
    try {
      const dek = await getDek(record);
      const enc = await api.records.getSummary(record.id);
      const iv = new Uint8Array(b64ToBuf(enc.iv));
      const [doc, pat] = await Promise.all([
        decryptText(b64ToBuf(enc.encryptedDoctorSummary), iv, dek),
        decryptText(b64ToBuf(enc.encryptedPatientSummary), iv, dek),
      ]);
      setDoctorSummary(doc); setPatientSummary(pat);
      setTab('patient');
    } catch { /* silent */ }
  }

  useEffect(() => { if (record?.hasAnalysis && privateKey) loadExistingSummary(); }, [record?.hasAnalysis, privateKey]);

  if (!record) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  const meta = TYPE_META[record.recordType] ?? TYPE_META.other;
  const tabs: { key: Tab; label: string }[] = [
    ...(fileUrl ? [{ key: 'file' as Tab, label: 'Document' }] : []),
    ...(patientSummary ? [{ key: 'patient' as Tab, label: 'Patient Summary' }] : []),
    ...(doctorSummary ? [{ key: 'doctor' as Tab, label: 'Clinical Summary' }] : []),
  ];

  return (
    <div className="max-w-4xl mx-auto animate-fade-in" style={{ padding: "28px 32px 40px" }}>
      {/* Header */}
      <div className="flex items-start gap-4 mb-6">
        <button onClick={() => navigate('/dashboard')}
          className="flex-shrink-0 p-2 rounded-xl bg-white border border-slate-100 shadow-card hover:shadow-card-md transition-all mt-0.5">
          <ArrowLeft className="w-4 h-4 text-slate-500" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
            {record.hasAnalysis && (
              <span className="badge bg-teal/10 text-teal border border-teal/20">
                <CheckCircle className="w-3 h-3" /> Analyzed
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 truncate">
            {record.title?.trim() || (record.doctorName ? `Dr. ${record.doctorName}` : 'Medical Record')}
          </h1>
          <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-slate-400">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(record.recordDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
            {record.fileName && (
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />{record.fileName}
              </span>
            )}
            {record.uploadedByName && (
              <span className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />Uploaded by {record.uploadedByName}
              </span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error mb-5">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-3 mb-6">
        <button onClick={handleDecrypt} disabled={decrypting} className="btn-secondary">
          {decrypting ? <><Loader2 className="w-4 h-4 animate-spin" />Opening…</> : <><Eye className="w-4 h-4" />View document</>}
        </button>
        <button onClick={handleAnalyze} disabled={analyzing} className="btn-primary">
          {analyzing ? <><Loader2 className="w-4 h-4 animate-spin" />Analyzing with AI…</> : <><Brain className="w-4 h-4" />Analyze with AI</>}
        </button>
        {record.hasAnalysis && (
          <button onClick={() => navigate('/diet')} className="btn-secondary">
            <Salad className="w-4 h-4" /> Diet advice
          </button>
        )}
      </div>

      {/* Tabs + content */}
      {tabs.length > 0 && (
        <>
          <div className="tab-bar mb-6">
            {tabs.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} className={`tab-item ${tab === t.key ? 'active' : ''}`}>
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'file' && fileUrl && (
            <div className="bg-white border border-slate-100 shadow-card rounded-2xl overflow-hidden">
              {fileMime.startsWith('image/') ? (
                <img src={fileUrl} alt="Medical record" className="w-full rounded-2xl" />
              ) : (
                <iframe src={fileUrl} title="Record" className="w-full h-[72vh] rounded-2xl border-0" />
              )}
            </div>
          )}

          {tab === 'doctor' && doctorSummary && (
            <div className="bg-white border border-slate-100 shadow-card rounded-2xl p-6 sm:p-8">
              <div className="flex items-center gap-2 mb-4">
                <Stethoscope className="w-5 h-5 text-teal" />
                <h2 className="text-base font-semibold text-slate-800">Clinical Summary</h2>
                <span className="ml-auto badge bg-violet-50 text-violet-600 border border-violet-200">For doctors</span>
              </div>
              <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-wrap">{doctorSummary}</p>
            </div>
          )}

          {tab === 'patient' && patientSummary && (
            <div className="bg-white border border-slate-100 shadow-card rounded-2xl p-6 sm:p-8">
              <div className="flex items-center gap-2 mb-4">
                <Brain className="w-5 h-5 text-ocean" />
                <h2 className="text-base font-semibold text-slate-800">What this means for you</h2>
                <span className="ml-auto badge bg-sky-50 text-sky-600 border border-sky-200">Plain language</span>
              </div>
              <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-wrap">{patientSummary}</p>
            </div>
          )}
        </>
      )}

      {tabs.length === 0 && (
        <div className="bg-white border border-slate-100 shadow-card rounded-2xl p-10 text-center">
          <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-4">
            <FileText className="w-7 h-7 text-slate-300" />
          </div>
          <h3 className="text-slate-700 font-semibold mb-2">Document not opened yet</h3>
          <p className="text-slate-400 text-sm">Click "View document" to open the file, or "Analyze with AI" to generate summaries.</p>
        </div>
      )}
    </div>
  );
}
