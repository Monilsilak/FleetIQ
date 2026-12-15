import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { compressImage, formatBytes } from '../utils/image.js';

const MAX_UPLOAD = 10 * 1024 * 1024; // matches the server limit

/**
 * Photo picker with live preview, automatic compression, retake and remove.
 * `file` is the selected (already compressed) File, `existingUrl` an already-saved image shown when no new file is chosen.
 * Pass capture="environment" to open the rear camera directly on phones.
 */
export default function ImagePicker({
  label, file, onChange, existingUrl, capture, maxDim = 1600, aspect = 'aspect-[4/3]', hint, disabled = false,
}) {
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onPick = async (e) => {
    const raw = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!raw) return;
    setError('');
    setBusy(true);
    try {
      if (raw.size > 50 * 1024 * 1024) throw new Error('That photo is larger than 50 MB.');
      const out = await compressImage(raw, { maxDim });
      if (out.size > MAX_UPLOAD) throw new Error(`Photo is still ${formatBytes(out.size)} after compression (max 10 MB).`);
      onChange(out);
    } catch (err) {
      setError(err.message || 'Could not read that photo.');
    } finally {
      setBusy(false);
    }
  };

  const shown = preview || existingUrl;
  return (
    <div className="space-y-1">
      {label && <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>}
      <div className={`relative overflow-hidden rounded-xl border ${file ? 'border-emerald-400' : 'border-dashed border-slate-300 dark:border-ink-600'} ${aspect} bg-slate-50 dark:bg-ink-900`}>
        {shown ? (
          <img src={shown} alt={label || 'Selected'} className="h-full w-full object-cover" />
        ) : (
          <button type="button" disabled={disabled || busy} onClick={() => inputRef.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-800">
            {capture ? <Camera className="h-6 w-6" /> : <ImagePlus className="h-6 w-6" />}
            <span>{capture ? 'Take / choose photo' : 'Choose image'}</span>
          </button>
        )}
        {busy && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 text-white"><Loader2 className="h-6 w-6 animate-spin" /></div>
        )}
        {shown && !busy && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/70 to-transparent p-1.5">
            <span className="text-[10px] text-white/90">{file ? formatBytes(file.size) : 'saved'}</span>
            <div className="flex gap-1">
              <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()} className="rounded-md bg-white/90 p-1 text-slate-900 hover:bg-white" aria-label="Replace photo"><RefreshCw className="h-3.5 w-3.5" /></button>
              {file && <button type="button" disabled={disabled} onClick={() => onChange(null)} className="rounded-md bg-white/90 p-1 text-red-600 hover:bg-white" aria-label="Remove photo"><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          </div>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/*" {...(capture ? { capture } : {})} className="hidden" onChange={onPick} disabled={disabled} />
      {hint && !error && <div className="text-[11px] text-slate-500">{hint}</div>}
      {error && <div className="text-[11px] text-red-600" role="alert">{error}</div>}
    </div>
  );
}
