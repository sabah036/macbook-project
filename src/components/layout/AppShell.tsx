'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  CloudOff,
  Laptop,
  LogOut,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { flushOfflineQueue, listQueuedUploads } from '@/lib/offline/queue';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

async function signOut() {
  await getSupabaseBrowserClient().auth.signOut().catch(() => undefined);
  window.location.href = '/login';
}

const NAV_ITEMS = [
  { href: '/intake', label: 'Intake', icon: Camera },
  { href: '/inventory', label: 'Stock', icon: Laptop },
  { href: '/sales', label: 'Sales', icon: ShoppingBag },
  { href: '/reports', label: 'Dashboard', icon: BarChart3 },
  { href: '/assistant', label: 'Assistant', icon: Bot },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const updateStatus = async () => {
      setIsOnline(navigator.onLine);
      try {
        const queued = await listQueuedUploads();
        setQueuedCount(queued.length);
        if (navigator.onLine && queued.length > 0) {
          setSyncing(true);
          const res = await flushOfflineQueue();
          setQueuedCount(res.remaining);
          setSyncing(false);
        }
      } catch {
        // IndexedDB unavailable in some restricted contexts
      }
    };

    updateStatus();
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    const interval = setInterval(updateStatus, 15000);
    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0 md:pl-56">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col md:w-56 md:fixed md:inset-y-0 md:left-0 z-30 bg-slate-900 text-slate-100 p-4">
        <div className="mb-6">
          <div className="text-lg font-bold tracking-tight text-sky-400">MacIntake</div>
          <div className="text-xs text-slate-400">Used MacBook Inventory</div>
        </div>
        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        {(!isOnline || queuedCount > 0) && (
          <div className="mt-auto rounded-lg bg-amber-500/15 border border-amber-500/30 p-2.5 text-xs text-amber-200 flex items-center gap-2">
            {syncing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {!isOnline
                ? `Offline (${queuedCount} queued)`
                : `Syncing ${queuedCount} photo(s)...`}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={signOut}
          className={`${!isOnline || queuedCount > 0 ? 'mt-2' : 'mt-auto'} flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200`}
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
        <span className="font-bold tracking-tight text-sky-400">MacIntake</span>
        <div className="flex items-center gap-3">
        {(!isOnline || queuedCount > 0) && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs text-amber-200">
            {syncing ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <CloudOff className="w-3 h-3" />
            )}
            {!isOnline ? `Offline · ${queuedCount}` : `Syncing · ${queuedCount}`}
          </span>
        )}
        <button type="button" onClick={signOut} aria-label="Sign out" className="p-1 text-slate-400 hover:text-white">
          <LogOut className="w-4 h-4" />
        </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto p-4 md:p-6">{children}</main>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-2 text-[11px] font-medium ${
                active ? 'text-sky-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
