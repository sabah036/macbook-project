'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ImageUp,
  Info,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { checkImageSharpness } from '@/lib/media/image-utils';

interface GuidedCameraCaptureProps {
  step: number;
  title: string;
  instructions: string;
  tips: string[];
  /** URL of the photo already uploaded for this unit, so the done state survives reloads */
  uploadedUrl?: string | null;
  uploading?: boolean;
  onCaptureAccepted: (file: File) => Promise<void> | void;
}

/** Corner brackets like document scanners (Cash App, Deepstash on Mobbin) */
function FrameCorners({ tone }: { tone: 'idle' | 'done' }) {
  const color = tone === 'done' ? 'border-emerald-400' : 'border-white/90';
  const base = `absolute w-7 h-7 ${color}`;
  return (
    <>
      <span className={`${base} top-3 left-3 border-t-[3px] border-l-[3px] rounded-tl-lg`} />
      <span className={`${base} top-3 right-3 border-t-[3px] border-r-[3px] rounded-tr-lg`} />
      <span className={`${base} bottom-3 left-3 border-b-[3px] border-l-[3px] rounded-bl-lg`} />
      <span className={`${base} bottom-3 right-3 border-b-[3px] border-r-[3px] rounded-br-lg`} />
    </>
  );
}

export function GuidedCameraCapture({
  step,
  title,
  instructions,
  tips,
  uploadedUrl,
  uploading,
  onCaptureAccepted,
}: GuidedCameraCaptureProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [sharpness, setSharpness] = useState<{ score: number; isBlurry: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [showTips, setShowTips] = useState(false);

  useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const previewUrl = localPreview ?? uploadedUrl ?? null;
  const done = Boolean(uploadedUrl) && !pendingFile && !uploading;
  const busy = checking || uploading;

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setChecking(true);
    setLocalPreview(URL.createObjectURL(file));
    const result = await checkImageSharpness(file);
    setSharpness(result);
    setChecking(false);

    if (!result.isBlurry) {
      setPendingFile(null);
      await onCaptureAccepted(file);
    } else {
      setPendingFile(file);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-start gap-3 p-4 pb-3">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
            done ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {done ? <CheckCircle2 className="w-4 h-4" /> : step}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-900 leading-tight">{title}</h3>
          <p className="text-xs text-slate-600 mt-1">{instructions}</p>
        </div>
        {done && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            Uploaded
          </span>
        )}
      </div>

      {/* Viewfinder: tap to open the camera */}
      <button
        type="button"
        onClick={() => cameraRef.current?.click()}
        disabled={busy}
        className="relative mx-4 block w-[calc(100%-2rem)] aspect-[4/3] rounded-xl bg-slate-950 overflow-hidden"
        aria-label={previewUrl ? `Retake ${title}` : `Take ${title} photo`}
      >
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={title} className="absolute inset-0 h-full w-full object-contain" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center">
            <Camera className="w-8 h-8 text-white/80" />
            <span className="text-sm font-medium text-white">Tap to take photo</span>
            <span className="text-[11px] text-white/60">Fill the frame with the window</span>
          </div>
        )}
        <FrameCorners tone={done ? 'done' : 'idle'} />
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-950/60 text-sm font-medium text-white">
            <Loader2 className="w-5 h-5 animate-spin" />
            {checking ? 'Checking sharpness…' : 'Uploading…'}
          </div>
        )}
      </button>

      {sharpness?.isBlurry && pendingFile && (
        <div className="mx-4 mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
          <div className="flex items-start gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Looks blurry — the serial number may be unreadable. Hold steady and retake.</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 text-white px-3 py-2.5 font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retake
            </button>
            <button
              type="button"
              onClick={async () => {
                const f = pendingFile;
                setPendingFile(null);
                await onCaptureAccepted(f);
              }}
              className="rounded-lg border border-amber-300 bg-white px-3 py-2.5 font-semibold text-amber-900"
            >
              Use anyway
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 p-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => cameraRef.current?.click()}
          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold active:scale-[0.99] disabled:opacity-50 ${
            done ? 'border border-slate-300 bg-white text-slate-800' : 'bg-slate-900 text-white'
          }`}
        >
          {done ? <RotateCcw className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
          {done ? 'Retake' : 'Take photo'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => libraryRef.current?.click()}
          aria-label="Choose from photo library"
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white p-3 text-slate-700 disabled:opacity-50"
        >
          <ImageUp className="w-4 h-4" />
        </button>
      </div>

      <div className="border-t border-slate-100">
        <button
          type="button"
          onClick={() => setShowTips((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-600"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" /> Capture tips
          </span>
          <ChevronDown className={`w-4 h-4 transition ${showTips ? 'rotate-180' : ''}`} />
        </button>
        {showTips && (
          <ul className="px-4 pb-3 space-y-1 text-xs text-slate-600 list-disc pl-8">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </section>
  );
}
