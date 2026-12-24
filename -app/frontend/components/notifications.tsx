'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

type NoticeKind = 'success' | 'error' | 'warning' | 'info';
type Notice = { id: number; kind: NoticeKind; title: string; message?: string };
type ConfirmOptions = { title: string; message: string; confirmLabel?: string; destructive?: boolean; requireText?: boolean };
type NoticeApi = { notify: (kind: NoticeKind, title: string, message?: string) => void; confirm: (options: ConfirmOptions) => Promise<boolean>; prompt: (options: Omit<ConfirmOptions, 'requireText'> & { placeholder?: string }) => Promise<string | null> };
const Context = createContext<NoticeApi | null>(null);
const themes = {
  success: { icon: CheckCircle2, style: 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100' },
  error: { icon: AlertCircle, style: 'border-red-200 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950 dark:text-red-100' },
  warning: { icon: TriangleAlert, style: 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100' },
  info: { icon: Info, style: 'border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100' },
};

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [dialog, setDialog] = useState<{ options: ConfirmOptions; resolve: (value: boolean) => void; prompt: boolean; resolveText?: (value: string | null) => void }>();
  const [answer, setAnswer] = useState('');
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const firstAction = useRef<HTMLButtonElement>(null);
  const notify = useCallback((kind: NoticeKind, title: string, message?: string) => {
    const id = Date.now() + Math.random();
    setNotices(current => [...current.slice(-3), { id, kind, title, message }]);
    if (kind !== 'error') window.setTimeout(() => setNotices(current => current.filter(notice => notice.id !== id)), 5000);
  }, []);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => setDialog({ options, resolve, prompt: false })), []);
  const prompt = useCallback((options: Omit<ConfirmOptions, 'requireText'> & { placeholder?: string }) => new Promise<string | null>(resolve => {
    setAnswer('');
    setDialog({ options: { ...options, requireText: true }, resolve: () => {}, resolveText: resolve, prompt: true });
  }), []);
  const close = useCallback((accepted: boolean) => {
    if (dialog) {
      if (dialog.prompt) dialog.resolveText?.(accepted ? answer.trim() : null);
      else dialog.resolve(accepted);
    }
    setDialog(undefined);
    setAnswer('');
  }, [answer, dialog]);
  useEffect(() => {
    if (!dialog) return;
    firstAction.current?.focus();
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') close(false); };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [close, dialog]);

  return <Context.Provider value={{ notify, confirm, prompt }}>
    {children}
    {hydrated && <div className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-[100] mx-auto flex max-h-[40dvh] max-w-lg flex-col gap-2 overflow-y-auto px-4" aria-label="Notifications">
      {notices.map(notice => { const { icon: Icon, style } = themes[notice.kind]; return <div key={notice.id} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live={notice.kind === 'error' ? 'assertive' : 'polite'}
        className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg ${style}`}><Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1"><p className="font-semibold">{notice.title}</p>{notice.message && <p className="mt-1 text-sm opacity-90">{notice.message}</p>}</div>
        <button type="button" aria-label="Dismiss notification" className="rounded p-1 hover:bg-black/5" onClick={() => setNotices(current => current.filter(item => item.id !== notice.id))}><X className="size-4" /></button>
      </div>; })}
    </div>}
    {hydrated && dialog && <div className="fixed inset-0 z-[110] grid place-items-center overflow-y-auto bg-slate-950/50 p-3 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget) close(false); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="global-dialog-title" aria-describedby="global-dialog-message" className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-gray-700 dark:bg-gray-900">
        <h2 id="global-dialog-title" className="text-lg font-semibold">{dialog.options.title}</h2>
        <p id="global-dialog-message" className="mt-2 text-sm text-gray-600 dark:text-gray-300">{dialog.options.message}</p>
        {dialog.prompt && <input autoFocus value={answer} onChange={event => setAnswer(event.target.value)} className="mt-4 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 dark:border-gray-700 dark:bg-gray-800" aria-label="Reason" />}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3"><button ref={firstAction} type="button" className="min-h-11 rounded-lg border px-4 dark:border-gray-700" onClick={() => close(false)}>Cancel</button>
          <button type="button" disabled={dialog.prompt && !answer.trim()} className={`min-h-11 rounded-lg px-4 font-medium text-white disabled:opacity-50 ${dialog.options.destructive ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-700 hover:bg-blue-800'}`}
            onClick={() => close(true)}>{dialog.options.confirmLabel || 'Confirm'}</button></div>
      </section>
    </div>}
  </Context.Provider>;
}

export function useNotifications() {
  const context = useContext(Context);
  if (!context) throw new Error('useNotifications must be used inside NotificationProvider');
  return context;
}
