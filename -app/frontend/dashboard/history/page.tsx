'use client';

import { useState } from 'react';
import { BusinessHistory, historyLabels } from '@/frontend/components/business-history';
import { useAccounts } from '@/frontend/lib/use-accounts';
import { PageHeader } from '@/frontend/components/page-header';

export default function History() {
  const [resource, setResource] = useState<keyof typeof historyLabels>('audit');
  const { accounts } = useAccounts();
  return <main className="page-content space-y-4">
    <PageHeader title="Business history" description="Search and review recorded business activity with date, status, and account filters." />
    <label className="block">Records<select value={resource} className="mt-1 block rounded border p-2 dark:bg-gray-800"
      onChange={event => setResource(event.target.value as keyof typeof historyLabels)}>
      {Object.entries(historyLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    <BusinessHistory key={resource} resource={resource} accounts={resource === 'finance' ? accounts : undefined} />
  </main>;
}
