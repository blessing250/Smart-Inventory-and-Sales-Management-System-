'use client';

import { signOut, useSession } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  FileBarChart,
  Landmark,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RotateCcw,
  Settings,
  ShoppingBasket,
  ShoppingCart,
  Truck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { redirect } from 'next/navigation';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const userRole = (session?.user as { role?: string } | undefined)?.role;

  useEffect(() => {
    if (!sidebarOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
        menuButton.current?.focus();
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    sidebar.current?.querySelector<HTMLAnchorElement>('a')?.focus();
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [sidebarOpen]);

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-xl text-gray-600">Loading...</div>
      </div>
    );
  }

  if (status === 'unauthenticated' || !['admin', 'employee'].includes(userRole ?? '')) {
    redirect('/login');
  }
  if (userRole === 'employee' && (pathname.startsWith('/dashboard/settings') ||
      pathname.startsWith('/dashboard/employees') || pathname.startsWith('/dashboard/history'))) {
    redirect('/dashboard');
  }

  const navGroups = [
    { title: 'Overview', items: [
      { name: 'Dashboard', href: '/dashboard', icon: BarChart3 },
    ] },
    { title: 'Inventory and supply', items: [
      { name: 'Products', href: '/dashboard/products', icon: Package },
      { name: 'Stock', href: '/dashboard/stock', icon: TrendingUp },
      { name: 'Purchases', href: '/dashboard/purchases', icon: ShoppingBasket },
      { name: 'Shipments', href: '/dashboard/shipments', icon: Truck },
      { name: 'Shipment exceptions', href: '/dashboard/shipments/reconciliation', icon: ClipboardList },
    ] },
    { title: 'Sales and customers', items: [
      { name: 'Sales / POS', href: '/dashboard/sales', icon: ShoppingCart },
      { name: 'Sales returns', href: '/dashboard/sales/returns', icon: RotateCcw },
      { name: 'Online orders', href: '/dashboard/orders', icon: ShoppingCart },
      { name: 'Payments', href: '/dashboard/payments', icon: CreditCard },
      { name: 'Customers and suppliers', href: '/dashboard/contacts', icon: Users },
    ] },
    { title: 'Finance and review', items: [
      { name: 'Finance', href: '/dashboard/finance', icon: Landmark },
      { name: 'Expenses', href: '/dashboard/finance/expenses', icon: ReceiptText },
      { name: 'Account reconciliation', href: '/dashboard/finance/reconciliation', icon: ClipboardList },
      { name: 'Reports', href: '/dashboard/reports', icon: FileBarChart },
      { name: 'History', href: '/dashboard/history', icon: ClipboardList },
      { name: 'Settings', href: '/dashboard/settings', icon: Settings },
      { name: 'Employees', href: '/dashboard/employees', icon: Users },
    ] },
  ];
  const visibleNavGroups = navGroups.map(group => ({
    ...group,
    items: group.items.filter(item => userRole === 'admin' || !['Settings', 'Employees', 'History'].includes(item.name)),
  })).filter(group => group.items.length > 0);
  const navItems = visibleNavGroups.flatMap(group => group.items);
  const currentPage = navItems
    .filter(item => item.href === pathname || (item.href !== '/dashboard' && pathname.startsWith(item.href + '/')))
    .sort((left, right) => right.href.length - left.href.length)[0];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <a href="#workspace-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:text-stone-950">
        Skip to workspace content
      </a>
      {/* Mobile Header */}
      <div className="fixed left-0 right-0 top-0 z-40 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800 lg:hidden">
        <Link href="/dashboard" aria-label="BizFlow Jewelry dashboard" className="group flex min-h-11 min-w-0 items-center gap-2 rounded-lg pr-2 transition hover:bg-gray-50 focus-visible:outline-emerald-700 dark:hover:bg-gray-700">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-800 text-sm font-bold text-white dark:bg-emerald-300 dark:text-gray-950">
            BJ
          </div>
          <span className="truncate font-bold text-gray-900 group-hover:text-emerald-800 dark:text-white dark:group-hover:text-emerald-200">BizFlow Jewelry</span>
        </Link>
        <button
          ref={menuButton}
          type="button"
          aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={sidebarOpen}
          aria-controls="workspace-navigation"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="min-h-11 min-w-11 rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-700"
        >
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        ref={sidebar}
        id="workspace-navigation"
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto bg-[#19251f] px-4 pb-5 pt-20 text-white transition-transform lg:z-30 lg:block lg:translate-x-0 lg:pt-5 ${
          sidebarOpen ? 'block' : 'hidden'
        }`}
      >
        <Link href="/dashboard" aria-label="BizFlow Jewelry dashboard" className="group mb-8 hidden min-h-11 items-center gap-3 rounded-lg transition hover:bg-white/5 focus-visible:outline-emerald-300 lg:flex">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 font-bold text-white">
            BJ
          </div>
          <span className="text-lg font-semibold leading-tight group-hover:text-emerald-200">BizFlow Jewelry</span>
        </Link>

        {/* Navigation */}
        <nav aria-label="Workspace" className="space-y-5">
          {visibleNavGroups.map(group => <div key={group.title} className="space-y-1">
          <p className="px-3 pb-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-emerald-200/75">{group.title}</p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const isActive = currentPage?.href === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setSidebarOpen(false)}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-100 text-emerald-950 shadow-sm dark:bg-emerald-200 dark:text-gray-950'
                    : 'text-gray-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={20} />
                {item.name}
              </Link>
            );
          })}</div>)}
        </nav>

        {/* User Section */}
        <div className="mt-5 border-t border-white/15 pt-4">
          <div className="p-4 bg-gray-800 rounded-lg mb-4">
            <p className="text-sm font-medium text-white mb-1">{session?.user?.name}</p>
            <p className="text-xs text-gray-400">{session?.user?.email}</p>
            <p className="text-xs text-blue-400 capitalize mt-1">{userRole || 'user'}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/' })}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-red-300/30 px-4 py-2 text-left text-red-100 transition hover:bg-red-900/40"
          >
            <LogOut size={20} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
        <div className="min-h-screen min-w-0 pt-16 lg:ml-72 lg:pt-0">
        <header className="hidden items-center justify-between gap-3 border-b border-gray-200 bg-white px-8 py-3 text-sm dark:border-gray-700 dark:bg-gray-800 lg:flex">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
            <Link href="/dashboard" className="hover:text-emerald-800 dark:hover:text-emerald-300">Workspace</Link>
            {currentPage && currentPage.href !== '/dashboard' && <><span aria-hidden="true">/</span><span aria-current="page" className="font-semibold text-gray-900 dark:text-white">{currentPage.name}</span></>}
          </nav>
          <div className="flex items-center gap-4">
            <Link className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-300 dark:text-gray-950 dark:hover:bg-emerald-200" href="/dashboard/sales">New sale</Link>
            {userRole === 'admin'
              ? <Link className="hidden text-gray-600 hover:underline sm:block dark:text-gray-300" href="/dashboard/settings">{session?.user?.name}</Link>
              : <span className="hidden text-gray-600 sm:block dark:text-gray-300">{session?.user?.name}</span>}
          </div>
        </header>
        <div id="workspace-content" tabIndex={-1}>{children}</div>
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && <button type="button" aria-label="Close navigation"
        className="fixed inset-0 z-40 bg-black/55 lg:hidden" onClick={() => setSidebarOpen(false)} />}
    </div>
  );
}
