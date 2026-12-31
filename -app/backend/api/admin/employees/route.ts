import { ownerRoute } from '@/backend/auth/auth-utils';
import { dataStore } from '@/backend/database/data-store';

export const GET = ownerRoute(() => ({ employees: dataStore.getEmployeeAccounts() }));
