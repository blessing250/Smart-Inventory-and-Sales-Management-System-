'use client';

import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Boxes,
  DollarSign,
  Package,
  PackageCheck,
  PackageX,
  Smartphone,
  ShoppingBasket,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatRwf } from '@/shared/finance/currency';
import { formatNative } from '@/shared/finance/native-display';
import type { Currency } from '@/shared/finance/settlement-money';
import type { DashboardStats, Product, Purchase, Sale } from '@/shared/types/inventory';
import { PageHeader } from '@/frontend/components/page-header';
import { MetricCard, SectionCard } from '@/frontend/components/metric-card';
import { StatusBadge } from '@/frontend/components/status-badge';
import { EmptyState } from '@/frontend/components/empty-state';
import { ResponsiveContainer, BarChart, Bar, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { businessDate } from '@/shared/business-date';

type Activity = { id: string; kind: string; amount: number; recorded_at: string; category: string | null; display_reference: string };
type StockActivity = { id: string; product_name: string; type: string; quantity: number; reason: string; movement_date: string; disposition: string | null };
type BestSeller = { name: string; units: number; sales: number };

const emptyStats: DashboardStats = {
  total_products: 0,
  total_stock: 0,
  total_sales_today: 0,
  total_revenue: 0,
  total_expenses: 0,
  total_profit: 0,
  inventory_value: 0,
  monthly_sales: 0,
  monthly_expenses: 0,
  supplier_balance: 0,
  customer_balance: 0,
  available_funds: 0,
  pending_shipments: 0,
  unresolved_shipments: 0,
  gross_profit_today: 0,
  cash_received_today: 0,
  mobile_money_received_today: 0,
  low_stock_count: 0,
  out_of_stock_count: 0,
  low_stock_items: [],
};

export default function DashboardPage() {
  const { data: session } = useSession();
  const [statsData, setStatsData] = useState<DashboardStats>(emptyStats);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [stockMovements, setStockMovements] = useState<StockActivity[]>([]);
  const [bestSellers, setBestSellers] = useState<BestSeller[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [accountBalances, setAccountBalances] = useState<{ id: string; name: string; currency: Currency; balance: number }[]>([]);
  const [salesTrend, setSalesTrend] = useState<{ day: string; sales: number; expenses: number }[]>([]);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      setLoading(true);
      try {
        const response = await fetch('/api/dashboard');
        if (!response.ok) throw new Error('Unable to load dashboard data.');
        const data: { stats: DashboardStats; products: Product[]; sales: Sale[]; purchases: Purchase[]; activities: Activity[];
          stockMovements: StockActivity[]; bestSellers: BestSeller[]; accountBalances: typeof accountBalances; salesTrend: typeof salesTrend } = await response.json();
        if (!active) return;
        setStatsData(data.stats);
        setProducts(data.products);
        setSales(data.sales);
        setPurchases(data.purchases);
        setActivities(data.activities);
        setStockMovements(data.stockMovements);
        setBestSellers(data.bestSellers);
        setAccountBalances(data.accountBalances);
        setSalesTrend(data.salesTrend);
        setError('');
      } catch (error) {
        if (active) setError(error instanceof Error ? error.message : 'Unable to load dashboard data.');
      } finally {
        if (active) setLoading(false);
      }
    };

    const refresh = () => { void loadDashboard(); };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [retry]);

  const businessToday = businessDate(new Date());
  const dateLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Africa/Kigali' })
    .format(new Date(`${businessToday}T12:00:00Z`));
  const performance = [
    { label: 'Sales today', value: formatRwf(statsData.total_revenue), description: 'Sale value, including unpaid balances', icon: ShoppingCart, tone: 'blue' as const },
    { label: 'Cash received', value: formatRwf(statsData.cash_received_today), description: 'Customer payments, net of reversals', icon: Banknote, tone: 'emerald' as const },
    { label: 'Mobile Money received', value: formatRwf(statsData.mobile_money_received_today), description: 'Customer payments, net of reversals', icon: Smartphone, tone: 'emerald' as const },
    { label: 'Expenses today', value: formatRwf(statsData.total_expenses), description: 'Operating expenses recorded today', icon: TrendingDown, tone: 'amber' as const },
    { label: 'Gross Profit', value: formatRwf(statsData.gross_profit_today), description: 'Sales less Cost of Goods Sold', icon: TrendingUp, tone: 'violet' as const },
    { label: 'Outstanding Balance', value: formatRwf(statsData.customer_balance), description: 'Amount still owed by customers', icon: DollarSign, tone: 'amber' as const },
    { label: 'Operating result', value: formatRwf(statsData.total_profit), description: 'Gross Profit less operating expenses', icon: TrendingUp, tone: 'violet' as const },
    { label: 'Available RWF funds', value: formatRwf(statsData.available_funds), description: 'Current RWF account balances', icon: Wallet, tone: 'neutral' as const },
  ];

  return (
    <main className="page-content">
      <PageHeader title={`Welcome back, ${session?.user?.name ?? 'Owner'}`}
        description={`Business overview for ${dateLabel}.`} />

      {error && <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        <span>{error}</span><button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-10 rounded-lg border border-red-300 px-3 font-semibold">Retry</button>
      </div>}
      {loading && !error && <p role="status" className="mb-5 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">Loading dashboard dataâ€¦</p>}

      {!loading && !error && <>
        <SectionCard title="Business performance" description="Sales show recorded sale value. Received amounts show successful customer payments.">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {performance.map(stat => <MetricCard key={stat.label} {...stat} />)}
          </div>
        </SectionCard>
        <SectionCard title="Inventory overview" description="Stock quantities and estimated inventory value." className="mt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="Products" value={String(statsData.total_products)} description="Active catalog items" icon={Package} href="/dashboard/products" tone="blue" />
            <MetricCard label="Units in stock" value={String(statsData.total_stock)} description="Across active products" icon={Boxes} href="/dashboard/stock" />
            <MetricCard label="Low stock" value={String(statsData.low_stock_count)} description="At or below minimum level" icon={AlertTriangle} href="/dashboard/stock" tone="amber" />
            <MetricCard label="Out of stock" value={String(statsData.out_of_stock_count)} description="Products with no units" icon={PackageX} href="/dashboard/stock" tone="amber" />
            <MetricCard label="Inventory value" value={formatRwf(statsData.inventory_value)} description="Estimated cost value" icon={PackageCheck} href="/dashboard/products" tone="violet" />
          </div>
        </SectionCard>
      </>}
      {!loading && !error && <section className="mb-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-semibold">Sales and expenses trend</h2><p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Net daily sales and recorded expenses over the last 14 Kigali dates.</p></div>
          <div className="flex gap-4 text-xs"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-700" />Sales</span>
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" />Expenses</span></div>
        </div>
        <div className="h-64 w-full" role="img" aria-label="Bar chart of net daily sales and expenses for the last fourteen days">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={salesTrend} margin={{ top: 8, right: 12, bottom: 2, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#9ca3af" opacity={0.25} />
            <XAxis dataKey="day" tickFormatter={value => String(value).slice(5)} tick={{ fill: '#68746c', fontSize: 12 }} />
            <YAxis tickFormatter={value => Number(value).toLocaleString()} width={72} tick={{ fill: '#68746c', fontSize: 12 }} />
            <Tooltip formatter={value => formatRwf(Number(value))} labelFormatter={value => `Kigali date ${value}`} />
            <Bar dataKey="sales" name="Sales" fill="#24704e" radius={[3, 3, 0, 0]} />
            <Bar dataKey="expenses" name="Expenses" fill="#c28524" radius={[3, 3, 0, 0]} />
          </BarChart></ResponsiveContainer>
        </div>
      </section>}

      {!loading && !error && <>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <SectionCard title="Best sellers" description="Top products by units sold in the last 30 days.">
          {bestSellers.length ? <ol className="space-y-3">{bestSellers.map((item, index) => <li key={`${item.name}-${index}`} className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span><span className="text-sm text-gray-600 dark:text-gray-300">{item.units} sold</span>
          </li>)}</ol> : <EmptyState title="No sales yet" description="Product rankings will appear after recorded sales." />}
        </SectionCard>
        <SectionCard title="Recent stock activity" description="Latest stock movements across products.">
          {stockMovements.length ? <ul className="divide-y divide-gray-200 dark:divide-gray-700">{stockMovements.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0"><p className="truncate font-medium">{row.product_name}</p><p className="text-xs text-gray-600 dark:text-gray-300">{row.reason} · {new Date(row.movement_date).toLocaleDateString()}</p></div>
            <StatusBadge tone={row.type === 'IN' ? 'success' : 'info'}>{row.type === 'IN' ? `+${row.quantity}` : `-${row.quantity}`}</StatusBadge>
          </li>)}</ul> : <EmptyState title="No stock activity" description="Stock adjustments and receipts will show here." />}
        </SectionCard>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <SectionCard title="Quick actions" description="Common tasks for running the shop." className="xl:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { href: '/dashboard/products', label: 'Add or manage products', icon: Package },
              { href: '/dashboard/sales', label: 'Record a sale', icon: ShoppingBasket },
              { href: '/dashboard/payments', label: 'Receive a payment', icon: Banknote },
              { href: '/dashboard/finance/expenses', label: 'Record an expense', icon: DollarSign },
              { href: '/dashboard/stock', label: 'Review inventory', icon: Boxes },
            ].map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="flex min-h-12 items-center gap-3 rounded-lg border border-gray-200 p-3 font-medium text-gray-900 transition hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-emerald-700 dark:border-gray-700 dark:text-white dark:hover:bg-gray-700">
              <Icon className="size-5 shrink-0 text-emerald-700" />{label}<ArrowUpRight className="ml-auto size-4 text-gray-500" />
            </Link>)}
          </div>
        </SectionCard>        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            Low Stock Alerts
          </h2>
          <div className="space-y-3 text-sm">
            {statsData.low_stock_items.length === 0 ? (
              <EmptyState title="Stock levels look healthy" description="No products are at or below their minimum quantity." />
            ) : statsData.low_stock_items.map((product) => (
              <div key={product.id} className="pb-3 border-b border-gray-200 dark:border-gray-700 last:border-0">
                <p className="font-medium text-gray-900 dark:text-white">{product.name}</p>
                <p className="text-red-600 dark:text-red-400">
                  <StatusBadge tone={product.quantity === 0 ? "danger" : "warning"}>{product.quantity === 0 ? "Out of stock" : `Low stock · ${product.quantity} left`}</StatusBadge><span className="ml-2 text-gray-600 dark:text-gray-300">Minimum {product.minimum_quantity}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <section className="mt-6 rounded-lg bg-white p-5 shadow dark:bg-gray-800">
        <h2 className="mb-3 font-semibold">Account balances</h2>
        {!accountBalances.length && <p>No account balances to show.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{accountBalances.map(account =>
          <li key={account.id} className="flex flex-wrap justify-between gap-2 border-b pb-2">
            <span>{account.name}</span><strong>{formatNative(account.balance,account.currency)}</strong>
          </li>)}</ul>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
          <div className="p-6 border-b border-gray-200 dark:border-gray-700">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Recently added products</h2>
          </div>
          <div data-table-scroll role="region" aria-label="Recently added products table; scroll horizontally for more columns" tabIndex={0} className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-sm font-semibold">Product</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold">Stock</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold">Selling Price</th>
                </tr>
              </thead>
              <tbody>
                {products.slice(0, 4).length === 0 ? <tr><td colSpan={3} className="p-5"><EmptyState title="No products yet" description="Add a product to start tracking your inventory." /></td></tr> : products.slice(0, 4).map((product) => (
                  <tr key={product.id} className="border-t border-gray-200 dark:border-gray-700">
                    <td className="px-6 py-4 text-sm font-medium">{product.name}</td>
                    <td className="px-6 py-4 text-sm">{product.quantity}</td>
                    <td className="px-6 py-4 text-sm">{formatRwf(product.selling_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
          <div className="p-6 border-b border-gray-200 dark:border-gray-700">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Recent Sales</h2>
          </div>
          <div className="divide-y divide-gray-200 dark:divide-gray-700">
            {sales.length === 0 ? <div className="p-5"><EmptyState title="No sales recorded" description="Completed sales will appear here." /></div> : sales.map((sale) => (
              <div key={sale.id} className="p-6 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{sale.sale_no}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {sale.customer_name || 'Walk-in'} · {sale.payment_method === 'Credit' ? 'Outstanding balance'
                      : sale.payment_method === 'Bank Transfer' ? 'Historical method: Bank Transfer' : `Paid via ${sale.payment_method}`}
                  </p>
                </div>
                <p className="font-semibold text-gray-900 dark:text-white">{formatRwf(sale.total_amount)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="rounded-lg bg-white p-6 shadow dark:bg-gray-800">
          <h2 className="font-semibold">Recent purchases</h2>
          {!purchases.length && <p className="py-3 text-sm">No purchases recorded.</p>}
          <ul className="divide-y divide-gray-200 dark:divide-gray-700">{purchases.map(row => <li className="flex justify-between gap-3 py-3" key={row.id}>
            <span>{row.purchase_no} · {row.supplier_name} · {new Date(row.purchase_date).toLocaleDateString()}</span><span>{formatRwf(row.total_amount)}</span>
          </li>)}</ul>
        </section>
        <section className="rounded-lg bg-white p-6 shadow dark:bg-gray-800">
          <h2 className="font-semibold">Recent financial activity</h2>
          {!activities.length && <p className="py-3 text-sm">No financial activity recorded.</p>}
          <ul className="divide-y divide-gray-200 dark:divide-gray-700">{activities.map(row => <li className="flex justify-between gap-3 py-3" key={row.id}>
            <span>{row.display_reference} · {row.category || row.kind.replaceAll('_', ' ')} · {new Date(row.recorded_at).toLocaleDateString()}</span><span>{formatRwf(row.amount)}</span>
          </li>)}</ul>
        </section>
      </div>
      </>}
    </main>
  );
}
