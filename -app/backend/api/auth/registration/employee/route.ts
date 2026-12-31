import type { NextRequest } from 'next/server';
import { submitRegistration } from '@/backend/auth/registration';

export const runtime = 'nodejs';
export const POST = (request: NextRequest) => submitRegistration(request, 'employee');
