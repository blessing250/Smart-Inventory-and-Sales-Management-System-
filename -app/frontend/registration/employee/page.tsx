import { RegistrationForm } from '../registration-form';

export default function EmployeeRegistrationPage() {
  return <main className="min-h-screen bg-linear-to-br from-emerald-50 to-stone-100 px-4 py-10 dark:from-gray-900 dark:to-gray-800 sm:py-16">
    <RegistrationForm kind="employee" />
  </main>;
}
