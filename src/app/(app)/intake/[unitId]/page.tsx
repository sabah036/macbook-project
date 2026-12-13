'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import { ExtractionProgress } from '@/components/intake/ExtractionProgress';
import { GuidedCameraCapture } from '@/components/intake/GuidedCameraCapture';
import {
  ACCESSORIES_OPTIONS,
  CONDITION_GRADES,
  MACOS_VERSIONS,
  defaultFunctionalResults,
  getDropdownOptions,
} from '@/lib/catalogue/mac-models';
import { calculateMargin, formatBDT } from '@/lib/format/currency';
import { buildListingDescription, buildListingTitle } from '@/lib/listings/template-builder';
import { compressProductPhoto } from '@/lib/media/image-utils';
import { flushOfflineQueue, uploadOrQueuePhoto } from '@/lib/offline/queue';
import { checkedPriceFor } from '@/lib/pricing/used-price';
import type {
  ConditionGrade,
  ExtractionRun,
  FunctionalCheckResult,
  KeyboardLayout,
  UnitPhoto,
  UnitRecord,
  WarrantyStatus,
} from '@/types/inventory';

type StepTab = 'specs' | 'photos' | 'review';

export default function UnitIntakeWizardPage() {
  const { unitId } = useParams<{ unitId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  // /intake/new: nothing is saved until the first photo is taken
  const isNew = unitId === 'new';
  const createdId = useRef<string | null>(null);

  const [step, setStep] = useState<StepTab>('specs');
  const [unit, setUnit] = useState<UnitRecord | null>(null);
  const [runs, setRuns] = useState<ExtractionRun[]>([]);
  const [aboutCaptured, setAboutCaptured] = useState(false);
  const [powerCaptured, setPowerCaptured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [serialConfirm, setSerialConfirm] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadingSpec, setUploadingSpec] = useState<'about_screen' | 'power_screen' | null>(null);
  const [showExtraction, setShowExtraction] = useState(false);
  const [extractStartedAt, setExtractStartedAt] = useState(() => Date.now());
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const autoStartedFor = useRef<string | null>(null);

  // Fields the user changed since the last save. A background refresh (polling,
  // photo upload) must never overwrite them.
  const dirtyFields = useRef<Set<string>>(new Set());
  const resumed = useRef(false);

  const loadUnit = useCallback(async () => {
    if (unitId === 'new') {
      setUnit((prev) => prev ?? blankUnit());
      return;
    }
    const res = await fetch(`/api/units/${unitId}`);
    if (!res.ok) return;
    const data = await res.json();
    setUnit((prev) => {
      if (!prev || !data.unit || dirtyFields.current.size === 0) return data.unit;
      const merged = { ...data.unit } as Record<string, unknown>;
      for (const k of dirtyFields.current) merged[k] = (prev as unknown as Record<string, unknown>)[k];
      return merged as unknown as UnitRecord;
    });
    setRuns(data.extractionRuns ?? []);
    // First load of a draft: resume where the user left off, not at step 1.
    if (!resumed.current && data.unit) {
      resumed.current = true;
      const ph: UnitPhoto[] = data.unit.unit_photos ?? [];
      const hasSpecs = ph.some((p) => p.kind === 'about_screen') && ph.some((p) => p.kind === 'power_screen');
      const productCount = ph.filter((p) => p.kind === 'product').length;
      if (hasSpecs && productCount >= 4) setStep('review');
      else if (hasSpecs) setStep('photos');
    }
    if (data.unit?.serial_number) {
      setSerialConfirm((cur) => cur || data.unit.serial_number);
    }
    const photos: UnitPhoto[] = data.unit?.unit_photos ?? [];
    if (photos.some((p) => p.kind === 'about_screen')) setAboutCaptured(true);
    if (photos.some((p) => p.kind === 'power_screen')) setPowerCaptured(true);
  }, [unitId]);

  useEffect(() => {
    loadUnit();
  }, [loadUnit]);

  // Poll while background extraction is queued/processing (NFR-1)
  const latestRun = runs[0];
  useEffect(() => {
    if (!latestRun || (latestRun.status !== 'queued' && latestRun.status !== 'processing')) {
      return;
    }
    const timer = setInterval(() => {
      loadUnit();
    }, 2000);
    return () => clearInterval(timer);
  }, [latestRun, loadUnit]);

  const flaggedSet = useMemo(
    () => new Set(latestRun?.flagged_fields ?? []),
    [latestRun],
  );

  const catalogue = useMemo(
    () =>
      getDropdownOptions({
        model_id: unit?.model_id,
        model_family: unit?.model_family,
        display_in: unit?.display_in,
        chip: unit?.chip,
      }),
    [unit?.model_id, unit?.model_family, unit?.display_in, unit?.chip],
  );

  // When the chip leaves only one possible release / core count, fill it in
  // instead of making the user pick from a list of one.
  useEffect(() => {
    if (!unit) return;
    const fills: Partial<UnitRecord> = {};
    if (catalogue.releases.length === 1 && unit.release_label !== catalogue.releases[0]) fills.release_label = catalogue.releases[0];
    if (!unit.cpu_cores && catalogue.cpuCores.length === 1) fills.cpu_cores = catalogue.cpuCores[0];
    if (!unit.gpu_cores && catalogue.gpuCores.length === 1) fills.gpu_cores = catalogue.gpuCores[0];
    const keys = Object.keys(fills);
    if (keys.length === 0) return;
    keys.forEach((k) => dirtyFields.current.add(k));
    setUnit((prev) => (prev ? { ...prev, ...fills } : prev));
  }, [unit, catalogue]);

  const startExtraction = useCallback(async () => {
    setErrorMessage(null);
    const res = await fetch(`/api/intake/${unitId}/extract`, { method: 'POST' });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setErrorMessage(body.error || `Could not start AI extraction (HTTP ${res.status})`);
      return;
    }
    const body = await res.json().catch(() => ({}));
    setActiveRunId(body.runId ?? null);
    setExtractStartedAt(Date.now());
    setShowExtraction(true);
    await loadUnit();
  }, [unitId, loadUnit]);

  // Start extraction only once BOTH spec screens are uploaded (either order, or after an offline sync),
  // always using the newest About + Power pair
  useEffect(() => {
    if (!unit) return;
    const newest = (kind: string) =>
      (unit.unit_photos ?? [])
        .filter((p) => p.kind === kind)
        .sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0];
    const about = newest('about_screen');
    const power = newest('power_screen');
    if (!about || !power) return;

    const key = `${about.id}:${power.id}`;
    if (autoStartedFor.current === key) return;
    const alreadyRun = runs.some(
      (r) => r.about_photo_id === about.id && r.power_photo_id === power.id,
    );
    if (alreadyRun) {
      autoStartedFor.current = key;
      return;
    }
    // A photo was retaken while a run is going: wait, and re-run with the newest pair when it ends
    const inProgress = runs[0] && (runs[0].status === 'queued' || runs[0].status === 'processing');
    if (inProgress) return;
    autoStartedFor.current = key;
    void startExtraction();
  }, [unit, runs, startExtraction]);

  /** Real unit id; on /intake/new the draft is created here, on the first photo. */
  const ensureUnitId = async (): Promise<string | null> => {
    if (!isNew) return unitId;
    if (createdId.current) return createdId.current;
    const res = await fetch('/api/intake/units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch_id: searchParams.get('batch') || null }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.unit?.id) {
      setErrorMessage(data.error || 'Could not save this MacBook. Check the connection and try again.');
      return null;
    }
    createdId.current = data.unit.id as string;
    return createdId.current;
  };

  const handleSpecPhotoAccepted = async (
    kind: 'about_screen' | 'power_screen',
    file: File,
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setUploadingSpec(kind);
    const label = kind === 'about_screen' ? 'About This Mac' : 'Power';
    const realId = await ensureUnitId();
    if (!realId) {
      setUploadingSpec(null);
      return;
    }

    const result = await uploadOrQueuePhoto({
      id: `${realId}-${kind}-${Date.now()}`,
      unitId: realId,
      kind,
      fileName: file.name || `${kind}.jpg`,
      mimeType: file.type || 'image/jpeg',
      blob: file, // Untouched full-res original (FR-10)
      originalBytes: file.size,
      sortOrder: kind === 'about_screen' ? 0 : 1,
      isCover: false,
    });
    setUploadingSpec(null);

    if (!result.ok) {
      if ('queued' in result && result.queued) {
        setStatusMessage(
          `No connection — ${label} photo saved on this phone. It uploads and AI starts automatically when you're back online.`,
        );
      } else {
        setErrorMessage(`Couldn't upload the ${label} photo: ${result.error}. Please try again.`);
      }
      return;
    }

    if (kind === 'about_screen') setAboutCaptured(true);
    if (kind === 'power_screen') setPowerCaptured(true);
    const otherDone = kind === 'about_screen' ? powerCaptured : aboutCaptured;
    if (!otherDone) {
      setStatusMessage(
        `${label} photo uploaded. Now take the ${kind === 'about_screen' ? 'Power' : 'About This Mac'} photo — AI starts as soon as both are in.`,
      );
    }
    if (isNew) {
      router.replace(`/intake/${realId}`); // now a real draft; the page reloads it
      return;
    }
    await loadUnit(); // the effect above starts extraction when both are present
  };

  const handleProductPhotosSelected = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    setErrorMessage(null);
    const realId = await ensureUnitId();
    if (!realId) {
      setUploadingPhoto(false);
      return;
    }

    const existingCount =
      (unit?.unit_photos ?? []).filter((p) => p.kind === 'product').length;

    const failures: string[] = [];
    let queued = 0;
    for (let i = 0; i < files.length; i++) {
      const original = files[i];
      const compressed = await compressProductPhoto(original);
      const result = await uploadOrQueuePhoto({
        id: `${realId}-product-${Date.now()}-${i}`,
        unitId: realId,
        kind: 'product',
        fileName: compressed.name || `product-${i}.jpg`,
        mimeType: compressed.type || 'image/jpeg',
        blob: compressed,
        originalBytes: original.size,
        sortOrder: existingCount + i + 2,
        isCover: existingCount === 0 && i === 0,
      });
      if (!result.ok) {
        if ('queued' in result && result.queued) queued++;
        else failures.push(result.error);
      }
    }
    if (failures.length > 0) {
      setErrorMessage(`${failures.length} photo(s) failed to upload: ${failures[0]}`);
    } else if (queued > 0) {
      setStatusMessage(`${queued} photo(s) saved offline — they upload automatically when you're back online.`);
    }

    await flushOfflineQueue();
    if (isNew) {
      router.replace(`/intake/${realId}`);
      return;
    }
    await loadUnit();
    setUploadingPhoto(false);
  };

  const updateField = (field: keyof UnitRecord, value: unknown) => {
    if (!unit) return;
    const edited = Array.from(new Set([...(unit.manually_edited_fields ?? []), field]));
    dirtyFields.current.add(field as string).add('manually_edited_fields');
    setUnit({ ...unit, [field]: value, manually_edited_fields: edited });
  };

  const updateLockCheck = (
    field: 'activation_lock_off' | 'mdm_free' | 'firmware_password_off',
    val: boolean,
  ) => {
    if (!unit) return;
    const currentChecks = unit.unit_checks ?? {
      unit_id: unit.id,
      activation_lock_off: false,
      mdm_free: false,
      firmware_password_off: false,
      functional_results: defaultFunctionalResults(),
    };
    dirtyFields.current.add('unit_checks');
    setUnit({
      ...unit,
      unit_checks: { ...currentChecks, [field]: val },
    });
  };

  const updateFunctionalItem = (
    itemKey: string,
    patch: Partial<FunctionalCheckResult>,
  ) => {
    if (!unit) return;
    const currentChecks = unit.unit_checks ?? {
      unit_id: unit.id,
      activation_lock_off: false,
      mdm_free: false,
      firmware_password_off: false,
      functional_results: defaultFunctionalResults(),
    };
    const nextResults = (
      currentChecks.functional_results.length > 0
        ? currentChecks.functional_results
        : defaultFunctionalResults()
    ).map((r) => (r.item === itemKey ? { ...r, ...patch } : r));

    dirtyFields.current.add('unit_checks');
    setUnit({
      ...unit,
      unit_checks: { ...currentChecks, functional_results: nextResults },
    });
  };

  const handleSave = async (targetStatus?: 'draft' | 'ready' | 'published') => {
    if (!unit) return;
    if (isNew) {
      setErrorMessage('Take the first photo before saving. Nothing is saved until then.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);

    if (
      flaggedSet.has('serial_number') &&
      unit.serial_number &&
      serialConfirm.trim().toUpperCase() !== unit.serial_number.trim().toUpperCase()
    ) {
      setErrorMessage('Serial confirmation does not match. Please re-enter carefully.');
      return;
    }

    setSaving(true);
    const res = await fetch(`/api/units/${unit.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_id: unit.model_id,
        model_family: unit.model_family,
        display_in: unit.display_in,
        release_label: unit.release_label,
        chip: unit.chip,
        cpu_cores: unit.cpu_cores,
        gpu_cores: unit.gpu_cores,
        ram_gb: unit.ram_gb,
        storage_gb: unit.storage_gb,
        serial_number: unit.serial_number,
        macos_version: unit.macos_version,
        warranty_status: unit.warranty_status,
        cycle_count: unit.cycle_count,
        battery_condition: unit.battery_condition,
        max_capacity_pct: unit.max_capacity_pct,
        charger_w: unit.charger_w,
        colour: unit.colour,
        keyboard_layout: unit.keyboard_layout,
        accessories: unit.accessories,
        condition_grade: unit.condition_grade,
        notes: unit.notes,
        selling_price: unit.selling_price,
        discount_price: unit.discount_price,
        cost_price: unit.cost_price,
        status: targetStatus ?? unit.status,
        unit_checks: unit.unit_checks,
        edited_fields: unit.manually_edited_fields,
      }),
    });

    const data = await res.json();
    setSaving(false);

    if (!res.ok) {
      setErrorMessage(data.error || 'Failed to save unit');
      return;
    }
    dirtyFields.current.clear();

    if (targetStatus === 'published' || targetStatus === 'ready') {
      router.push(`/units/${unit.id}`);
      return;
    }
    setStatusMessage('Draft saved');
    await loadUnit();
  };

  if (!unit) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading unit...
      </div>
    );
  }

  const productPhotos = (unit.unit_photos ?? []).filter((p) => p.kind === 'product');
  const specPhotos = (unit.unit_photos ?? []).filter(
    (p) => p.kind === 'about_screen' || p.kind === 'power_screen',
  ) as (UnitPhoto & { signed_url?: string | null })[];

  const locksConfirmed = Boolean(
    unit.unit_checks?.activation_lock_off &&
      unit.unit_checks?.mdm_free &&
      unit.unit_checks?.firmware_password_off,
  );
  const margin = calculateMargin(unit.selling_price, unit.cost_price, unit.discount_price);
  const priceSuggestion = checkedPriceFor(unit, unit.discount_price || unit.selling_price);

  const specsMissing = (
    [
      ['model_family', 'model'],
      ['chip', 'chip'],
      ['ram_gb', 'memory'],
      ['storage_gb', 'storage'],
      ['serial_number', 'serial'],
      ['condition_grade', 'condition'],
    ] as const
  )
    // A sealed (brand-new) MacBook may be listed without a serial.
    .filter(([k]) => !unit[k] && !(k === 'serial_number' && unit.condition_grade === 'sealed'))
    .map(([, label]) => label);
  const specsDone = specsMissing.length === 0;
  const priceDone = Boolean(unit.selling_price && unit.selling_price > 0);
  const failCount = (unit.unit_checks?.functional_results ?? []).filter((r) => r.status === 'fail').length;
  const publishBlockers = [
    ...(unit.condition_grade !== 'sealed' && (!unit.serial_number || unit.serial_number.length < 8)
      ? ['serial number']
      : []),
    ...(!locksConfirmed ? ['confirm 3 locks'] : []),
    ...(!priceDone ? ['selling price'] : []),
  ];

  const newestSpec = (kind: 'about_screen' | 'power_screen') =>
    specPhotos
      .filter((p) => p.kind === kind)
      .sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0];

  const steps = [
    { id: 'specs' as const, label: 'Spec screens', done: aboutCaptured && powerCaptured },
    { id: 'photos' as const, label: `Photos (${productPhotos.length})`, done: productPhotos.length >= 4 },
    {
      id: 'review' as const,
      label: 'Details',
      done: unit.status === 'ready' || unit.status === 'published',
    },
  ];

  const highlightClass = (field: string) =>
    flaggedSet.has(field)
      ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-400'
      : 'border-slate-300 bg-white';

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="font-mono text-lg font-bold text-slate-900">
            {isNew ? 'Used MacBook' : unit.internal_code}
          </span>
          <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium uppercase text-slate-700">
            {isNew ? 'not saved yet' : unit.status}
          </span>
        </div>
        {latestRun && (
          <div className="text-xs flex items-center gap-1.5">
            {(latestRun.status === 'queued' || latestRun.status === 'processing') && (
              <button
                type="button"
                onClick={() => {
                  setActiveRunId(null);
                  setShowExtraction(true);
                }}
                className="inline-flex items-center gap-1 text-sky-700 font-medium"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Extracting specs...
              </button>
            )}
            {latestRun.status === 'completed' && (
              <button
                type="button"
                onClick={() => {
                  setActiveRunId(null);
                  setShowExtraction(true);
                }}
                className="inline-flex items-center gap-1 text-emerald-700 font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" /> AI Extracted
              </button>
            )}
            {latestRun.status === 'failed' && (
              <button
                type="button"
                onClick={() => {
                  setActiveRunId(null);
                  setShowExtraction(true);
                }}
                className="inline-flex items-center gap-1 text-rose-700 font-medium"
              >
                <AlertCircle className="w-3.5 h-3.5" /> AI failed
              </button>
            )}
          </div>
        )}
      </div>

      {/* Stepper with completion checks (Shopee / Vestiaire pattern on Mobbin) */}
      <nav aria-label="Intake steps" className="flex items-center gap-1">
        {steps.map((tab, i) => (
          <div key={tab.id} className="flex flex-1 items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => setStep(tab.id)}
              aria-current={step === tab.id ? 'step' : undefined}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 py-1"
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                  tab.done
                    ? 'bg-emerald-600 text-white'
                    : step === tab.id
                      ? 'bg-sky-600 text-white ring-4 ring-sky-100'
                      : 'bg-slate-200 text-slate-600'
                }`}
              >
                {tab.done ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
              </span>
              <span
                className={`truncate text-[11px] font-semibold ${
                  step === tab.id ? 'text-slate-900' : 'text-slate-500'
                }`}
              >
                {tab.label}
              </span>
            </button>
            {i < steps.length - 1 && (
              <span className={`mb-5 h-0.5 w-6 shrink-0 rounded ${tab.done ? 'bg-emerald-500' : 'bg-slate-200'}`} />
            )}
          </div>
        ))}
      </nav>

      {statusMessage && (
        <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && step !== 'review' && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {showExtraction && (
        <ExtractionProgress
          run={activeRunId ? runs.find((r) => r.id === activeRunId) : latestRun}
          unit={unit}
          startedAt={
            activeRunId || !latestRun ? extractStartedAt : Date.parse(latestRun.created_at)
          }
          onClose={() => {
            setShowExtraction(false);
            setActiveRunId(null);
          }}
          onRetry={() => startExtraction()}
          onKeepShooting={() => {
            setShowExtraction(false);
            setActiveRunId(null);
            setStep('photos');
          }}
          onRetake={() => {
            setShowExtraction(false);
            setActiveRunId(null);
            setStep('specs');
          }}
          onReview={() => {
            setShowExtraction(false);
            setActiveRunId(null);
            setStep('review');
          }}
        />
      )}

      {uploadingSpec && (
        <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Uploading {uploadingSpec === 'about_screen' ? 'About This Mac' : 'Power'} photo…
        </div>
      )}

      {/* STEP 1: Spec Screenshots */}
      {step === 'specs' && (
        <div className="space-y-4">
          <GuidedCameraCapture
            step={1}
            title="About This Mac"
            instructions="System Settings → General → About. Model, Chip, Memory, Serial and Storage must be visible."
            tips={[
              'Scroll so Serial Number and Storage are on screen',
              'Hold the phone parallel to the screen to avoid glare',
              'Turn screen brightness up; step back slightly if you see stripes',
            ]}
            uploadedUrl={newestSpec('about_screen')?.signed_url}
            uploading={uploadingSpec === 'about_screen'}
            onCaptureAccepted={(file) => handleSpecPhotoAccepted('about_screen', file)}
          />
          <GuidedCameraCapture
            step={2}
            title="System Report → Power"
            instructions="Plug the charger in, then open System Information → Power."
            tips={[
              'Include Cycle Count, Condition and Maximum Capacity',
              'Scroll to AC Charger Information so the wattage shows',
              'The battery serial is not the Mac serial — that one comes from photo 1',
            ]}
            uploadedUrl={newestSpec('power_screen')?.signed_url}
            uploading={uploadingSpec === 'power_screen'}
            onCaptureAccepted={(file) => handleSpecPhotoAccepted('power_screen', file)}
          />
          {aboutCaptured && powerCaptured ? (
            <StickyAction
              onClick={() => setStep('photos')}
              label="Next: product photos"
              hint={
                latestRun && (latestRun.status === 'queued' || latestRun.status === 'processing')
                  ? 'AI is reading the specs in the background'
                  : undefined
              }
            />
          ) : (
            <button
              type="button"
              onClick={() => setStep('review')}
              className="w-full py-2 text-center text-xs font-medium text-slate-500 underline underline-offset-2"
            >
              Can’t take these? Enter specs by hand
            </button>
          )}
        </div>
      )}

      {/* STEP 2: 4–8 Product Photos — guided angle tiles */}
      {step === 'photos' && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div>
              <h3 className="font-semibold text-slate-900">Product photos</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                These go on the listing. Shoot at least 4 angles. Tap ★ to choose the cover.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {productPhotos.map((p) => (
                <div
                  key={p.id}
                  className={`relative aspect-square overflow-hidden rounded-xl border-2 ${
                    p.is_cover ? 'border-sky-500' : 'border-transparent'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.display_path || ''} alt="Product angle" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label={p.is_cover ? 'Cover photo' : 'Set as cover photo'}
                    onClick={async () => {
                      await fetch(`/api/intake/${unit.id}/photos`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ coverPhotoId: p.id }),
                      });
                      await loadUnit();
                    }}
                    className={`absolute right-1 top-1 rounded-full p-1 ${
                      p.is_cover ? 'bg-sky-600 text-white' : 'bg-black/50 text-white'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                  {p.is_cover && (
                    <span className="absolute bottom-1 left-1 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      Cover
                    </span>
                  )}
                </div>
              ))}
              {PHOTO_ANGLES.slice(productPhotos.length, Math.max(productPhotos.length + 1, 6)).map((angle) => (
                <label
                  key={angle}
                  className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center text-slate-500 active:bg-slate-100"
                >
                  {uploadingPhoto ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                  <span className="px-1 text-[11px] font-medium leading-tight">{angle}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    disabled={uploadingPhoto}
                    onChange={(e) => {
                      // Copy first: clearing the input empties the live FileList
                      const picked = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      void handleProductPhotosSelected(picked);
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          {productPhotos.length >= 4 ? (
            <StickyAction onClick={() => setStep('review')} label="Next: details & publish" />
          ) : (
            <div className="space-y-1 text-center">
              <p className="text-xs text-slate-500">
                {4 - productPhotos.length} more photo{4 - productPhotos.length === 1 ? '' : 's'} needed for a good listing
              </p>
              <button
                type="button"
                onClick={() => setStep('review')}
                className="py-1 text-xs font-medium text-slate-500 underline underline-offset-2"
              >
                Skip for now
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 3: Single-Screen Review Form */}
      {step === 'review' && (
        <div className="space-y-3">
          {latestRun && (latestRun.status === 'queued' || latestRun.status === 'processing') && (
            <button
              type="button"
              onClick={() => {
                setActiveRunId(null);
                setShowExtraction(true);
              }}
              className="flex w-full items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-left text-xs text-sky-900"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              AI is still reading the spec photos — fields fill in automatically. Tap to watch.
            </button>
          )}

          <ReviewSection
            title="1. Specs"
            done={specsDone}
            summary={specsDone ? buildListingTitle(unit) : `To fill: ${specsMissing.join(', ')}`}
          >
          {/* Original spec photos reference + Re-run button (FR-11) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Spec photos (internal)
              </h3>
              <button
                type="button"
                onClick={() => startExtraction()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                <RefreshCw className="w-3 h-3" /> Re-run AI
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {specPhotos.map((sp) => (
                <a
                  key={sp.id}
                  href={sp.signed_url || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                >
                  {sp.signed_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={sp.signed_url} alt={sp.kind} className="w-full h-20 object-cover" />
                  ) : (
                    <div className="h-28 flex items-center justify-center text-xs text-slate-400">
                      {sp.kind}
                    </div>
                  )}
                </a>
              ))}
            </div>
          </div>

          {/* Core Specs Form with Highlighted Filtered Dropdowns (FR-6) */}
          <div className="space-y-3">
            {flaggedSet.size > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Fields in amber weren’t read confidently — check or pick them.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Serial Number *</span>
                <input
                  type="text"
                  value={unit.serial_number ?? ''}
                  onChange={(e) => updateField('serial_number', e.target.value.toUpperCase())}
                  placeholder="10 or 12 chars"
                  className={`w-full rounded-lg border px-3 py-2 font-mono ${highlightClass('serial_number')}`}
                />
              </label>

              {flaggedSet.has('serial_number') && (
                <label className="space-y-1">
                  <span className="text-xs font-medium text-amber-700">
                    Re-type Serial to Confirm *
                  </span>
                  <input
                    type="text"
                    value={serialConfirm}
                    onChange={(e) => setSerialConfirm(e.target.value.toUpperCase())}
                    placeholder="Confirm serial"
                    className="w-full rounded-lg border border-amber-500 bg-amber-50 px-3 py-2 font-mono"
                  />
                </label>
              )}

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Model Family</span>
                <select
                  value={unit.model_family ?? ''}
                  onChange={(e) => updateField('model_family', e.target.value || null)}
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('model_family')}`}
                >
                  <option value="">Select model...</option>
                  {['MacBook Air', 'MacBook Pro'].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Display Size (in)</span>
                <select
                  value={unit.display_in ?? ''}
                  onChange={(e) =>
                    updateField('display_in', e.target.value ? Number(e.target.value) : null)
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('display_in')}`}
                >
                  <option value="">Select size...</option>
                  {catalogue.displaySizes.map((s) => (
                    <option key={s} value={s}>
                      {s}-inch
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Chip / Processor</span>
                <select
                  value={unit.chip ?? ''}
                  onChange={(e) => updateField('chip', e.target.value || null)}
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('chip')}`}
                >
                  <option value="">Select chip...</option>
                  {catalogue.chips.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Release</span>
                <select
                  value={unit.release_label ?? ''}
                  onChange={(e) => updateField('release_label', e.target.value || null)}
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('release_label')}`}
                >
                  <option value="">Select release...</option>
                  {catalogue.releases.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">CPU Cores</span>
                <select
                  value={unit.cpu_cores ?? ''}
                  onChange={(e) =>
                    updateField('cpu_cores', e.target.value ? Number(e.target.value) : null)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Select CPU cores...</option>
                  {catalogue.cpuCores.map((c) => (
                    <option key={c} value={c}>
                      {c}-core CPU
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">GPU Cores</span>
                <select
                  value={unit.gpu_cores ?? ''}
                  onChange={(e) =>
                    updateField('gpu_cores', e.target.value ? Number(e.target.value) : null)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Select GPU cores...</option>
                  {catalogue.gpuCores.map((g) => (
                    <option key={g} value={g}>
                      {g === 0 ? 'Integrated Intel' : `${g}-core GPU`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">RAM</span>
                <select
                  value={unit.ram_gb ?? ''}
                  onChange={(e) =>
                    updateField('ram_gb', e.target.value ? Number(e.target.value) : null)
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('ram_gb')}`}
                >
                  <option value="">Select RAM...</option>
                  {catalogue.ramOptions.map((r) => (
                    <option key={r} value={r}>
                      {r} GB
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Storage</span>
                <select
                  value={unit.storage_gb ?? ''}
                  onChange={(e) =>
                    updateField('storage_gb', e.target.value ? Number(e.target.value) : null)
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('storage_gb')}`}
                >
                  <option value="">Select storage...</option>
                  {catalogue.storageOptions.map((s) => (
                    <option key={s} value={s}>
                      {s >= 1024 ? `${s / 1024} TB` : `${s} GB`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Colour</span>
                <select
                  value={unit.colour ?? ''}
                  onChange={(e) => updateField('colour', e.target.value || null)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Select colour...</option>
                  {catalogue.colours.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Keyboard Layout</span>
                <select
                  value={unit.keyboard_layout}
                  onChange={(e) =>
                    updateField('keyboard_layout', e.target.value as KeyboardLayout)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="us">US</option>
                  <option value="uk">UK</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">macOS Version</span>
                <select
                  value={unit.macos_version ?? ''}
                  onChange={(e) => updateField('macos_version', e.target.value || null)}
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('macos_version')}`}
                >
                  <option value="">Select macOS...</option>
                  {MACOS_VERSIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Warranty / Coverage</span>
                <select
                  value={unit.warranty_status}
                  onChange={(e) =>
                    updateField('warranty_status', e.target.value as WarrantyStatus)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="unknown">Unknown</option>
                  <option value="expired">Expired</option>
                  <option value="active">Active</option>
                  <option value="applecare">AppleCare+</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Battery Cycle Count</span>
                <input
                  type="number"
                  value={unit.cycle_count ?? ''}
                  onChange={(e) =>
                    updateField('cycle_count', e.target.value ? Number(e.target.value) : null)
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('cycle_count')}`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Max Capacity %</span>
                <input
                  type="number"
                  value={unit.max_capacity_pct ?? ''}
                  onChange={(e) =>
                    updateField(
                      'max_capacity_pct',
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('max_capacity_pct')}`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Charger Wattage</span>
                <select
                  value={unit.charger_w ?? ''}
                  onChange={(e) =>
                    updateField(
                      'charger_w',
                      e.target.value !== '' ? Number(e.target.value) : null,
                    )
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${highlightClass('charger_w')}`}
                >
                  <option value="">Select charger...</option>
                  {catalogue.chargerOptions.map((w) => (
                    <option key={w} value={w}>
                      {w === 0 ? 'No charger' : `${w} W`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Condition Grade</span>
                <select
                  value={unit.condition_grade ?? ''}
                  onChange={(e) =>
                    updateField(
                      'condition_grade',
                      (e.target.value as ConditionGrade) || null,
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Select grade...</option>
                  {CONDITION_GRADES.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label} — {g.summary}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Accessories multi-select */}
            <div className="pt-2">
              <span className="text-xs font-medium text-slate-600 block mb-1.5">
                Accessories Included
              </span>
              <div className="flex flex-wrap gap-2">
                {ACCESSORIES_OPTIONS.map((acc) => {
                  const checked = (unit.accessories ?? []).includes(acc.value);
                  return (
                    <button
                      key={acc.value}
                      type="button"
                      onClick={() => {
                        const next = checked
                          ? unit.accessories.filter((a) => a !== acc.value)
                          : [...(unit.accessories ?? []), acc.value];
                        updateField('accessories', next);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-medium border ${
                        checked
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {acc.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          </ReviewSection>

          <ReviewSection
            title="2. Security & condition checks"
            done={locksConfirmed}
            summary={
              locksConfirmed
                ? `Locks confirmed${failCount > 0 ? ` · ${failCount} fault${failCount === 1 ? '' : 's'} noted` : ''}`
                : 'Confirm the 3 security locks'
            }
          >
          {/* Lock Checklist (FR-9) */}
          <div
            className={`rounded-xl border p-4 space-y-2.5 ${
              locksConfirmed
                ? 'border-emerald-200 bg-emerald-50/50'
                : 'border-rose-200 bg-rose-50/60'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
              {locksConfirmed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <Lock className="w-4 h-4 text-rose-600" />
              )}
              <span>Security & Lock Checklist (Required to Publish)</span>
            </div>
            {(
              [
                ['activation_lock_off', 'Find My / Activation Lock is OFF'],
                ['mdm_free', 'No company MDM profile enrolled'],
                ['firmware_password_off', 'No firmware / EFI password set'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(unit.unit_checks?.[key])}
                  onChange={(e) => updateLockCheck(key, e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {/* Functional Checklist (FR-8) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Functional test (optional — only mark what fails)
            </h3>
            <div className="divide-y divide-slate-100">
              {(unit.unit_checks?.functional_results?.length
                ? unit.unit_checks.functional_results
                : defaultFunctionalResults()
              ).map((item) => (
                <div key={item.item} className="py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-slate-800">{item.label}</span>
                    <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => updateFunctionalItem(item.item, { status: 'pass' })}
                        className={`px-2.5 py-1 ${
                          item.status === 'pass'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-slate-600'
                        }`}
                      >
                        Pass
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFunctionalItem(item.item, { status: 'fail' })}
                        className={`px-2.5 py-1 ${
                          item.status === 'fail'
                            ? 'bg-rose-600 text-white'
                            : 'bg-white text-slate-600'
                        }`}
                      >
                        Fail
                      </button>
                    </div>
                  </div>
                  {item.status === 'fail' && (
                    <input
                      type="text"
                      placeholder="Describe fault (shown in listing notes)..."
                      value={item.note ?? ''}
                      onChange={(e) =>
                        updateFunctionalItem(item.item, { note: e.target.value })
                      }
                      className="w-full rounded-lg border border-rose-300 bg-rose-50/40 px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          </ReviewSection>

          <ReviewSection
            title="3. Price"
            done={priceDone}
            summary={
              priceDone
                ? `${formatBDT(unit.discount_price || unit.selling_price)}${margin ? ` · margin ${margin.marginPct}%` : ''}`
                : 'Set a selling price'
            }
          >
          {/* Pricing (FR-7) */}
          <div className="space-y-3">
            {priceSuggestion && (
              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <TrendingUp className="h-4 w-4 text-sky-600" /> Suggested price
                </span>
                <div className="text-xs text-slate-600">
                  {formatBDT(priceSuggestion.price)} · similar ads {formatBDT(priceSuggestion.low)}–{formatBDT(priceSuggestion.high)}
                </div>
                {priceSuggestion.warning && (
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      priceSuggestion.warning === 'too_cheap' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'
                    }`}
                  >
                    {priceSuggestion.warning === 'too_cheap'
                      ? 'This looks low next to similar machines. Worth checking it isn’t a typo or a problem with the unit.'
                      : 'This looks high next to similar machines. It may sit unsold longer at this price.'}
                  </div>
                )}
                {!unit.selling_price && (
                  <button
                    type="button"
                    onClick={() => updateField('selling_price', priceSuggestion.price)}
                    className="text-xs font-semibold text-sky-700"
                  >
                    Use suggested price {formatBDT(priceSuggestion.price)}
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Selling Price *</span>
                <input
                  type="number"
                  value={unit.selling_price ?? ''}
                  onChange={(e) =>
                    updateField(
                      'selling_price',
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  placeholder="e.g. 125000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Cost Price (Owner)</span>
                <input
                  type="number"
                  value={unit.cost_price ?? ''}
                  onChange={(e) =>
                    updateField(
                      'cost_price',
                      e.target.value ? Number(e.target.value) : 0,
                    )
                  }
                  placeholder="e.g. 105000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-slate-600">Discount Price</span>
                <input
                  type="number"
                  value={unit.discount_price ?? ''}
                  onChange={(e) =>
                    updateField(
                      'discount_price',
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            {margin && (
              <div className="text-xs font-medium text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">
                Live Margin: {formatBDT(margin.profit)} ({margin.marginPct}%)
              </div>
            )}
            <textarea
              rows={2}
              placeholder="Internal / extra listing notes..."
              value={unit.notes ?? ''}
              onChange={(e) => updateField('notes', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          </ReviewSection>

          <ReviewSection title="Listing preview" done={false} hideStatus summary="What customers will see">
          {/* Listing Preview (FR-12) */}
          <div className="space-y-2">
            <div className="font-semibold text-slate-900">{buildListingTitle(unit)}</div>
            <pre className="whitespace-pre-wrap text-xs text-slate-700 font-sans">
              {buildListingDescription(unit)}
            </pre>
          </div>

          </ReviewSection>

          {/* Actions: one primary (Publish), one quiet (Save for later) */}
          <div className="sticky bottom-20 z-10 -mx-1 space-y-2 rounded-2xl bg-white/95 p-2 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur md:bottom-4">
            {errorMessage && (
              <p className="flex items-start gap-1.5 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {errorMessage}
              </p>
            )}
            {publishBlockers.length > 0 && (
              <p className="flex items-start gap-1.5 text-xs text-slate-600">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>To publish: {publishBlockers.join(' · ')}</span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800 disabled:opacity-50"
              >
                Save for later
              </button>
              <button
                type="button"
                disabled={saving || publishBlockers.length > 0}
                onClick={() => handleSave('published')}
                className="flex-1 rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white disabled:bg-slate-300"
              >
                {saving ? 'Saving…' : 'Publish to Stock'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Primary action pinned above the bottom nav so it is always reachable with a thumb */
function StickyAction({
  label,
  hint,
  onClick,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <div className="sticky bottom-20 z-10 -mx-1 rounded-2xl bg-white/90 p-1 backdrop-blur md:bottom-4">
      {hint && <p className="pb-1.5 text-center text-[11px] text-slate-500">{hint}</p>}
      <button
        type="button"
        onClick={onClick}
        className="w-full rounded-xl bg-sky-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 active:scale-[0.99]"
      >
        {label}
      </button>
    </div>
  );
}

const PHOTO_ANGLES = ['Front, lid open', 'Lid closed', 'Keyboard', 'Left side', 'Right side', 'Bottom', 'Screen on', 'Close-up'];

/** Collapsible review section with a done check and one-line summary */
function ReviewSection({
  title,
  summary,
  done,
  hideStatus,
  children,
}: {
  title: string;
  summary: string;
  done: boolean;
  hideStatus?: boolean;
  children: React.ReactNode;
}) {
  // Open what still needs work; collapse what's done. Decided once on mount so it
  // doesn't snap shut while the user is typing.
  const [open, setOpen] = useState(!done && !hideStatus);
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        {!hideStatus && (
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
              done ? 'bg-emerald-600 text-white' : 'border-2 border-slate-300'
            }`}
          >
            {done && <CheckCircle2 className="h-4 w-4" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">{title}</span>
          <span className={`block truncate text-xs ${done || hideStatus ? 'text-slate-500' : 'text-amber-700'}`}>
            {summary}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-4 border-t border-slate-100 p-4">{children}</div>}
    </section>
  );
}

/** Placeholder shown on /intake/new before the first photo creates the real draft. */
function blankUnit(): UnitRecord {
  return {
    id: 'new',
    internal_code: 'New',
    status: 'draft',
    unit_photos: [],
    unit_checks: null,
    accessories: [],
    manually_edited_fields: [],
    keyboard_layout: 'us',
    warranty_status: 'unknown',
  } as unknown as UnitRecord;
}
