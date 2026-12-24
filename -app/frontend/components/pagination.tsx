'use client';

export function Pagination({ page, size, total, onPageChange, onSizeChange, label = 'records' }: {
  page: number;
  size: number;
  total: number;
  onPageChange: (page: number) => void;
  onSizeChange?: (size: number) => void;
  label?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const first = total === 0 ? 0 : (current - 1) * size + 1;
  const last = Math.min(current * size, total);
  const start = Math.max(1, Math.min(current - 2, pages - 4));
  const end = Math.min(pages, Math.max(start + 4, current + 2));
  const pageNumbers = Array.from({ length: end - start + 1 }, (_, index) => start + index);
  const button = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-gray-300 px-3 text-sm font-medium hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:hover:bg-gray-700';

  return <nav aria-label={`${label} pagination`} className="flex flex-col gap-3 border-t border-gray-200 pt-4 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-600 dark:text-gray-300">
      <span aria-live="polite">Showing {first}–{last} of {total} {label}</span>
      {onSizeChange && <label className="flex items-center gap-2">
        <span>Rows</span>
        <select aria-label="Rows per page" className="min-h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-800"
          value={size} onChange={event => onSizeChange(Number(event.target.value))}>
          {[10, 20, 50, 100].map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>}
    </div>
    <div className="flex flex-wrap items-center gap-1.5" aria-label={`Page ${current} of ${pages}`}>
      <button type="button" className={button} aria-label="First page" disabled={current === 1} onClick={() => onPageChange(1)}>First</button>
      <button type="button" className={button} aria-label="Previous page" disabled={current === 1} onClick={() => onPageChange(current - 1)}>Previous</button>
      {start > 1 && <><button type="button" className={button} onClick={() => onPageChange(1)}>1</button>
        {start > 2 && <span aria-hidden="true" className="px-1 text-gray-500">…</span>}</>}
      {pageNumbers.map(value => <button key={value} type="button" aria-current={value === current ? 'page' : undefined}
        aria-label={`Page ${value}`} onClick={() => onPageChange(value)}
        className={`${button} ${value === current ? 'border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900 dark:border-emerald-300 dark:bg-emerald-300 dark:text-gray-950' : ''}`}>
        {value}
      </button>)}
      {end < pages && <>{end < pages - 1 && <span aria-hidden="true" className="px-1 text-gray-500">…</span>}
        <button type="button" className={button} onClick={() => onPageChange(pages)}>{pages}</button></>}
      <button type="button" className={button} aria-label="Next page" disabled={current === pages} onClick={() => onPageChange(current + 1)}>Next</button>
      <button type="button" className={button} aria-label="Last page" disabled={current === pages} onClick={() => onPageChange(pages)}>Last</button>
    </div>
  </nav>;
}
