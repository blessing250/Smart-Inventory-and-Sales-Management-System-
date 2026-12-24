import type { ReactNode } from 'react';

export function PageHeader({ title, description, actions }: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return <header className="mb-6 flex flex-col gap-4 border-b border-gray-200 pb-5 dark:border-gray-700 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-800 dark:text-emerald-300">BizFlow Jewelry</p>
      <h1 className="text-2xl font-bold tracking-tight text-gray-950 dark:text-white sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-600 dark:text-gray-300">{description}</p>
    </div>
    {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
  </header>;
}
