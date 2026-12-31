'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, Gem, LockKeyhole, Mail, UserRound } from 'lucide-react';

type Kind = 'owner' | 'employee';

export function RegistrationForm({ kind }: { kind: Kind }) {
  const router = useRouter();
  const [ownerAvailable, setOwnerAvailable] = useState<boolean | null>(kind === 'owner' ? null : true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (kind !== 'owner') return;
    let active = true;
    void fetch('/api/auth/registration/availability', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Registration availability is temporarily unavailable.');
        const result = await response.json() as { ownerRegistrationAvailable?: boolean };
        if (active) setOwnerAvailable(result.ownerRegistrationAvailable === true);
      }).catch(() => { if (active) setOwnerAvailable(false); });
    return () => { active = false; };
  }, [kind]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch(`/api/auth/registration/${kind}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          password: String(form.get('password') ?? ''),
        }),
      });
      const result = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(result.error ?? 'Registration could not be completed.');
      if (kind === 'owner') {
        router.replace('/login?registered=owner');
        return;
      }
      setComplete(true);
      formElement.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Registration could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  if (kind === 'owner' && ownerAvailable === null) return <p role="status" className="mt-6 text-center text-sm text-stone-600">Checking owner registration availability…</p>;
  if (kind === 'owner' && ownerAvailable === false) return <section role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-950">
    <h2 className="font-semibold">Owner registration is closed</h2>
    <p className="mt-2">A business owner account has already been registered, or registration is temporarily unavailable.</p>
    <Link href="/login" className="mt-4 inline-flex min-h-11 items-center font-semibold underline">Continue to sign in</Link>
  </section>;

  return <div className="mx-auto w-full max-w-lg">
    <Link href="/login" className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-emerald-900 underline dark:text-emerald-200">
      <ArrowLeft size={16} /> Back to sign in
    </Link>
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-lg dark:border-gray-700 dark:bg-gray-800 sm:p-9">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-900 text-white"><Gem size={23} /></div>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-emerald-800 dark:text-emerald-300">BizFlow Jewelry</p>
          <h1 className="text-2xl font-bold text-stone-950 dark:text-white">{kind === 'owner' ? 'Set up the business owner' : 'Create an employee account'}</h1></div>
      </div>
      <p className="mb-6 text-sm leading-6 text-stone-600 dark:text-gray-300">
        {kind === 'owner'
          ? 'The first owner account is available once. Keep these credentials private.'
          : 'Employee accounts need owner approval before they can access the workspace.'}
      </p>
      {complete ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
        <h2 className="font-semibold">Registration submitted</h2>
        <p className="mt-2">Your account is pending approval. You can sign in after an administrator approves it.</p>
        <Link href="/login" className="mt-4 inline-flex min-h-11 items-center font-semibold underline">Return to sign in</Link>
      </div> : <>
        {error && <p role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-medium text-stone-800 dark:text-gray-200" htmlFor="registration-name">Full name
            <span className="relative mt-2 block"><UserRound aria-hidden="true" className="absolute left-3 top-3 text-stone-400" size={18} />
              <input id="registration-name" name="name" autoComplete="name" required minLength={2} maxLength={150}
                className="min-h-12 w-full rounded-lg border border-stone-300 bg-white pl-10 pr-3 text-stone-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white" /></span>
          </label>
          <label className="block text-sm font-medium text-stone-800 dark:text-gray-200" htmlFor="registration-email">Email address
            <span className="relative mt-2 block"><Mail aria-hidden="true" className="absolute left-3 top-3 text-stone-400" size={18} />
              <input id="registration-email" name="email" type="email" autoComplete="email" required maxLength={254}
                className="min-h-12 w-full rounded-lg border border-stone-300 bg-white pl-10 pr-3 text-stone-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white" /></span>
          </label>
          <label className="block text-sm font-medium text-stone-800 dark:text-gray-200" htmlFor="registration-password">Password
            <span className="relative mt-2 block"><LockKeyhole aria-hidden="true" className="absolute left-3 top-3 text-stone-400" size={18} />
              <input id="registration-password" name="password" type="password" autoComplete="new-password" required minLength={12}
                className="min-h-12 w-full rounded-lg border border-stone-300 bg-white pl-10 pr-3 text-stone-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 dark:border-gray-600 dark:bg-gray-700 dark:text-white" />
              <span className="mt-1 block text-xs font-normal text-stone-500">At least 12 characters; maximum 72 UTF-8 bytes.</span></span>
          </label>
          <button disabled={loading} className="min-h-12 w-full rounded-lg bg-emerald-900 px-4 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {loading ? 'Creating account…' : kind === 'owner' ? 'Create owner account' : 'Submit for approval'}
          </button>
        </form>
      </>}
    </section>
  </div>;
}
