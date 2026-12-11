'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';

interface QrLabelUnit {
  id: string;
  internal_code: string;
  title?: string;
  serial_number?: string | null;
}

export function QrLabelSheet({ units }: { units: QrLabelUnit[] }) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    Promise.all(
      units.map(async (u) => {
        const url = `${origin}/units/${u.id}`;
        const dataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
        return [u.id, dataUrl] as const;
      }),
    ).then((entries) => {
      if (active) setQrMap(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [units]);

  return (
    <div className="space-y-3">
      <div className="no-print flex items-center justify-between">
        <span className="text-xs text-slate-500">
          50×30mm thermal or A4 sticker sheet ({units.length} label{units.length === 1 ? '' : 's'})
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-medium"
        >
          <Printer className="w-3.5 h-3.5" /> Print Label
        </button>
      </div>

      <div className="print-label-sheet grid grid-cols-2 sm:grid-cols-3 gap-3">
        {units.map((u) => (
          <div
            key={u.id}
            className="print-label flex items-center gap-2.5 rounded-lg border border-slate-300 bg-white p-2.5"
          >
            {qrMap[u.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrMap[u.id]} alt={u.internal_code} className="w-16 h-16 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-mono text-sm font-bold text-slate-900 truncate">
                {u.internal_code}
              </div>
              {u.title && (
                <div className="text-[11px] text-slate-600 line-clamp-2">{u.title}</div>
              )}
              {u.serial_number && (
                <div className="font-mono text-[10px] text-slate-500 truncate">
                  SN: {u.serial_number}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
