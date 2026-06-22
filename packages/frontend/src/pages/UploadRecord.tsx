import { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Upload, FileText, X, CheckCircle, AlertCircle, Loader2, CloudUpload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import { generateDEK, encryptFile, wrapDEK, bufToB64, b64ToBuf, importPublicKey } from '../crypto/crypto';

const RECORD_TYPES = [
  { value: 'lab_report',    label: 'Lab Report',         desc: 'Blood tests, urine, biopsy' },
  { value: 'consultation',  label: 'Consultation Notes',  desc: 'Doctor visit records' },
  { value: 'prescription',  label: 'Prescription',        desc: 'Medications & dosage' },
  { value: 'scan',          label: 'Scan / Imaging',      desc: 'X-ray, MRI, CT, ultrasound' },
  { value: 'other',         label: 'Other',               desc: 'Any other document' },
];

const STEPS = [
  { icon: Upload,       label: 'Processing file' },
  { icon: Upload,       label: 'Uploading securely' },
  { icon: CheckCircle, label: 'Saved securely' },
];

export default function UploadRecord() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);

  // Optional: upload on behalf of a family member (FULL access). When set, the
  // record is encrypted to that member's key and saved under their profile.
  const targetProfileId = searchParams.get('profileId');
  const [target, setTarget] = useState<{ id: string; name: string; pubKey: CryptoKey } | null>(null);

  useEffect(() => {
    if (!targetProfileId || !profile || targetProfileId === profile.id) { setTarget(null); return; }
    let cancelled = false;
    api.profiles.getPublicKey(targetProfileId)
      .then(async p => {
        const pubKey = await importPublicKey(b64ToBuf(p.publicKey));
        if (!cancelled) setTarget({ id: p.id, name: p.name, pubKey });
      })
      .catch(() => { if (!cancelled) setError('Could not load that family member'); });
    return () => { cancelled = true; };
  }, [targetProfileId, profile]);

  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [recordType, setRecordType] = useState('lab_report');
  const [recordDate, setRecordDate] = useState(new Date().toISOString().split('T')[0]);
  const [doctorName, setDoctorName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState(-1);
  const [error, setError] = useState('');

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) setFile(f);
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !profile) return;
    setError(''); setUploading(true); setUploadStep(0);

    try {
      const uploadProfileId = target?.id ?? profile.id;
      const uploadPubKey    = target?.pubKey ?? profile.publicKey;

      const dek = await generateDEK();
      const { ciphertext, iv } = await encryptFile(file, dek);
      setUploadStep(1);

      const wrappedDek = await wrapDEK(dek, uploadPubKey);

      const metadata = JSON.stringify({
        profileId: uploadProfileId, recordType, recordDate,
        title: title.trim() || file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '),
        doctorName: doctorName || undefined,
        fileName: file.name,
        iv: bufToB64(iv), wrappedDek: bufToB64(wrappedDek),
      });

      const form = new FormData();
      form.append('metadata', metadata);
      form.append('file', new Blob([ciphertext], { type: 'application/octet-stream' }), file.name);

      const { id } = await api.records.upload(form);
      setUploadStep(2);
      setTimeout(() => target ? navigate(-1) : navigate(`/records/${id}`), 500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
      setUploadStep(-1);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-1">Upload a record</h1>
        <p className="text-slate-400 text-sm">Your files are stored securely.</p>
        {target && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            <FileText className="w-4 h-4 flex-shrink-0" />
            Uploading to <strong>&nbsp;{target.name}'s&nbsp;</strong> records on their behalf.
          </div>
        )}
      </div>

      {/* Upload steps indicator */}
      {uploading && (
        <div className="bg-white border border-slate-100 shadow-card rounded-2xl p-5 mb-6">
          <p className="text-xs text-slate-400 mb-3 font-semibold uppercase tracking-wider">Uploading…</p>
          <div className="flex items-center gap-4">
            {STEPS.map((s, i) => (
              <div key={s.label} className="flex items-center gap-2 text-sm">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                  i < uploadStep ? 'bg-teal' : i === uploadStep ? 'bg-ocean animate-pulse' : 'bg-slate-100'
                }`}>
                  {i < uploadStep
                    ? <CheckCircle className="w-3.5 h-3.5 text-white" />
                    : i === uploadStep
                    ? <Loader2 className="w-3 h-3 text-white animate-spin" />
                    : <span className="text-xs text-slate-400">{i + 1}</span>
                  }
                </div>
                <span className={`hidden sm:block text-xs ${i <= uploadStep ? 'text-slate-700' : 'text-slate-400'}`}>{s.label}</span>
                {i < STEPS.length - 1 && <div className={`h-px w-8 ${i < uploadStep ? 'bg-teal' : 'bg-slate-200'}`} />}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-100 shadow-card rounded-2xl p-6 sm:p-8">
        {error && <div className="alert alert-error mb-6"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}

        <form onSubmit={handleUpload} className="space-y-6">
          {/* Drop zone */}
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`relative rounded-2xl border-2 border-dashed transition-all duration-200 cursor-pointer text-center p-10
              ${dragging ? 'border-teal bg-teal/5' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'}
              ${file ? 'border-teal/40 bg-mint/30' : ''}
            `}
          >
            <input ref={fileRef} type="file" className="sr-only"
              onChange={e => setFile(e.target.files?.[0] ?? null)} />

            {file ? (
              <div className="flex items-center justify-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-teal/10 border border-teal/20 flex items-center justify-center">
                  <FileText className="w-6 h-6 text-teal" />
                </div>
                <div className="text-left">
                  <p className="font-semibold text-slate-800 text-sm">{file.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
                <button type="button" onClick={e => { e.stopPropagation(); setFile(null); }}
                  className="ml-auto p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-4">
                  <CloudUpload className="w-6 h-6 text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700 mb-1">Drop your file here, or click to browse</p>
                <p className="text-xs text-slate-400">PDF, PNG, JPG, or any document · Up to 200 MB</p>
              </>
            )}
          </div>

          {/* Report name */}
          <div>
            <label className="label">Report name</label>
            <input className="input" type="text" placeholder="e.g. Complete Blood Count — Nov 2025"
              value={title} onChange={e => setTitle(e.target.value)} />
            <p className="text-[11px] text-slate-400 mt-1">A friendly name shown in your Reports list. Defaults to the file name if left blank.</p>
          </div>

          {/* Record type */}
          <div>
            <label className="label">Record type</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {RECORD_TYPES.map(t => (
                <button key={t.value} type="button" onClick={() => setRecordType(t.value)}
                  className={`p-3 rounded-xl border text-left transition-all duration-150 ${
                    recordType === t.value
                      ? 'border-teal/40 bg-teal/5 text-slate-800'
                      : 'border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700'
                  }`}>
                  <p className="text-xs font-semibold">{t.label}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">{t.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Date of record</label>
              <input className="input" type="date" value={recordDate} onChange={e => setRecordDate(e.target.value)} required />
            </div>
            <div>
              <label className="label">Doctor name <span className="text-slate-400 normal-case tracking-normal font-normal">(optional)</span></label>
              <input className="input" type="text" placeholder="Dr. Sharma" value={doctorName} onChange={e => setDoctorName(e.target.value)} />
            </div>
          </div>

          <button type="submit" disabled={!file || uploading} className="btn-primary w-full justify-center py-3">
            {uploading
              ? <><Loader2 className="w-4 h-4 animate-spin" />Uploading…</>
              : <><Upload className="w-4 h-4" />Upload</>
            }
          </button>
        </form>
      </div>
    </div>
  );
}
