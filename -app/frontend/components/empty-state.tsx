import type { ReactNode } from 'react';
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-gray-300 px-4 py-7 text-center dark:border-gray-600">
    <p className="font-medium text-gray-900 dark:text-white">{title}</p>
    {description && <p className="mx-auto mt-1 max-w-md text-sm text-gray-600 dark:text-gray-300">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>;
}
