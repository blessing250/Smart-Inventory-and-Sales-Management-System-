import { registrationAvailability } from '@/backend/auth/registration';

export const runtime = 'nodejs';
export const GET = () => registrationAvailability();
