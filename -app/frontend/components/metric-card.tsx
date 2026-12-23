import Link from 'next/link';
import type { ComponentType, ReactNode } from 'react';

type Tone = 'emerald' | 'amber' | 'blue' | 'violet' | 'neutral';
const tones: Record<Tone, string> = {
  emerald: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
  amber: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
  blue: 'bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100',
  violet: 'bg-violet-50 text-violet-900 dark:bg-violet-950 dark:text-violet-100',
  neutral: 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-gray-100',
};

export function MetricCard({ label, value, description, icon: Icon, tone = 'neutral', href }: {
  label: string;
  value: string;
  description?: string;
  icon: ComponentType<{ className?: string }>;
  tone?: Tone;
  href?: string;
}) {
  const content = <>
    <div className="flex min-w-0 items-start justify-between gap-3">
      <p className="text-sm font-medium text-gray-600 dark:text-gray-300">{label}</p>
      <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}><Icon className="size-5" /></span>
    </div>
    <p className="mt-3 break-words text-2xl font-bold tracking-tight text-gray-950 dark:text-white">{value}</p>
    {description && <p className="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-300">{description}</p>}
  </>;
  const classes = 'block min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5';
  return href ? <Link href={href} className={`${classes} transition hover:border-emerald-300 hover:shadow-md focus-visible:outline-emerald-700`}>{content}</Link>
    : <article className={classes}>{content}</article>;
}

export function SectionCard({ title, description, action, children, className = '' }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return <section className={`min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5 ${className}`}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="font-semibold text-gray-950 dark:text-white">{title}</h2>{description && <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{description}</p>}</div>
      {action}
    </div>
    {children}
  </section>;
}
