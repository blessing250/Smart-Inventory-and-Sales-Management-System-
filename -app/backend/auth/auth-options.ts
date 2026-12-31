import { type NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { dataStore } from '@/backend/database/data-store';
import { databaseUpgradeMessage } from '../database/business-db';
import { safePostgresErrorDetails } from '../database/safe-postgres-error.mjs';
import { accountSessionStamp, validAccountSession } from './owner-session';

const loginSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(6).refine(value => Buffer.byteLength(value) <= 72, 'Password is too long.'),
});

type OwnerAuthUser = NonNullable<ReturnType<typeof dataStore.getUserByEmail>>;
type OwnerAuthStore = Pick<typeof dataStore, 'getUserByEmail'>;
type AuthDiagnosticLogger = Pick<Console, 'info' | 'error'>;
type AuthDependencies = { store: OwnerAuthStore; logger: AuthDiagnosticLogger };

function logDiagnostic(logger: AuthDiagnosticLogger, level: 'info' | 'error', event: string,
  details: Record<string, string | number | undefined> = {}) {
  logger[level](JSON.stringify({ event, time: new Date().toISOString(), ...details }));
}

function errorDiagnosticDetails(error: unknown) {
  return safePostgresErrorDetails(error);
}

export async function authorizeCredentials(credentials: Record<string, unknown> | undefined,
  dependencies: AuthDependencies = { store: dataStore, logger: console }) {
  const { store, logger } = dependencies;
  try {
    const { email, password } = await loginSchema.parseAsync(credentials);
    const user: OwnerAuthUser | undefined = store.getUserByEmail(email);
    if (!user || user.status !== 'active' || !bcrypt.compareSync(password, user.password_hash)) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      stamp: accountSessionStamp(user),
    };
  } catch (error) {
    if (databaseUpgradeMessage(error)) throw new Error('SchemaUpgradeRequired');
    if (!(error instanceof z.ZodError)) {
      logDiagnostic(logger, 'error', 'auth.credentials_check_failed', errorDiagnosticDetails(error));
    }
    return null;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      authorize: credentials => authorizeCredentials(credentials),
    }),
  ],
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: string }).role;
        token.stamp = (user as { stamp?: string }).stamp;
      } else {
        const current = typeof token.id === 'string' ? dataStore.getUserById(token.id) : undefined;
        if (!validAccountSession(current, token.role, token.stamp)) throw new Error('Session expired.');
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string; role?: unknown }).id = token.id as string;
        (session.user as { id?: string; role?: unknown }).role = token.role;
      }
      return session;
    },
  },
  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60,
  },
  secret: process.env.NEXTAUTH_SECRET,
  logger: {
    error(code) {
      if (code !== 'JWT_SESSION_ERROR') console.error(JSON.stringify({ event: 'auth.error', code }));
    },
  },
};
