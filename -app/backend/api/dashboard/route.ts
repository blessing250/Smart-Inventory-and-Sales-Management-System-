import { dataStore } from '@/backend/database/data-store';
import { businessRoute } from '@/backend/auth/auth-utils';
export const GET = businessRoute(() => ({
  stats: dataStore.getDashboardStats(), products: dataStore.getProducts(4), sales: dataStore.getSales(10),
  activities: dataStore.getRecentDashboardActivities(6), purchases: dataStore.getPurchases(6),
  stockMovements: dataStore.getRecentDashboardStock(6), bestSellers: dataStore.getDashboardBestSellers(30),
  accountBalances: dataStore.getAccountBalances(), salesTrend: dataStore.getDashboardTrend(14),
}));
