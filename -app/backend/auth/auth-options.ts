import { type NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { dataStore } from '@/backend/database/data-store';
import { databaseUpgradeMessage } from '../database/business-db';
import { safePostgresErrorDetails } from '../database/safe-postgres-error.mjs';
import { ownerSessionStamp, validOwnerSession } from './owner-session';

const loginSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(6).refine(value => Buffer.byteLength(value) <= 72, 'Password is too long.'),
});

const digest = (password: string) => createHash('sha256').update(password).digest();

type OwnerAuthUser = NonNullable<ReturnType<typeof dataStore.getUserByEmail>>;
type OwnerAuthStore = Pick<typeof dataStore, 'getUserByEmail' | 'provisionOwner'>;
type AuthDiagnosticLogger = Pick<Console, 'info' | 'error'>;
export type OwnerProvisioningEnvironment = {
  BIZFLOW_OWNER_EMAIL?: string;
  BIZFLOW_OWNER_PASSWORD?: string;
  BIZFLOW_OWNER_NAME?: string;
};
type AuthDependencies = { store: OwnerAuthStore; environment: OwnerProvisioningEnvironment; logger: AuthDiagnosticLogger };

function logDiagnostic(logger: AuthDiagnosticLogger, level: 'info' | 'error', event: string,
  details: Record<string, string | number | undefined> = {}) {
  logger[level](JSON.stringify({ event, time: new Date().toISOString(), ...details }));
}

function errorDiagnosticDetails(error: unknown) {
  return safePostgresErrorDetails(error);
}

export async function authorizeCredentials(credentials: Record<string, unknown> | undefined,
  dependencies: AuthDependencies = {
    store: dataStore,
    environment: {
      BIZFLOW_OWNER_EMAIL: process.env.BIZFLOW_OWNER_EMAIL,
      BIZFLOW_OWNER_PASSWORD: process.env.BIZFLOW_OWNER_PASSWORD,
      BIZFLOW_OWNER_NAME: process.env.BIZFLOW_OWNER_NAME,
    },
    logger: console,
  }) {
  const { store, environment, logger } = dependencies;
  try {
    const { email, password } = await loginSchema.parseAsync(credentials);

    let user: OwnerAuthUser | undefined = store.getUserByEmail(email);
    if (!user) {
      const ownerEmail = environment.BIZFLOW_OWNER_EMAIL?.trim();
      if (!ownerEmail) {
        logDiagnostic(logger, 'info', 'auth.owner_email_config_missing');
        return null;
      }
      if (email.toLowerCase() !== ownerEmail.toLowerCase()) {
        logDiagnostic(logger, 'info', 'auth.owner_email_mismatch');
        return null;
      }

      const initialPassword = environment.BIZFLOW_OWNER_PASSWORD;
      if (!initialPassword) {
        logDiagnostic(logger, 'info', 'auth.owner_password_config_missing');
        return null;
      }
      if (initialPassword.length < 12 || Buffer.byteLength(initialPassword) > 72) {
        logDiagnostic(logger, 'info', 'auth.owner_password_config_invalid_length');
        return null;
      }

      if (timingSafeEqual(digest(password), digest(initialPassword))) {
        logDiagnostic(logger, 'info', 'auth.owner_provisioning_started');
        try {
          store.provisionOwner(environment.BIZFLOW_OWNER_NAME?.trim() || 'Owner', ownerEmail, initialPassword);
          user = store.getUserByEmail(ownerEmail);
          if (!user || user.role !== 'admin') {
            throw new Error('Provisioned owner could not be loaded for verification.');
          }
          logDiagnostic(logger, 'info', 'auth.owner_provisioning_succeeded');
        } catch (error) {
          logDiagnostic(logger, 'error', 'auth.owner_provisioning_failed', errorDiagnosticDetails(error));
          throw error;
        }
      }
    }

    if (user?.role !== 'admin' || !bcrypt.compareSync(password, user.password_hash)) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      stamp: ownerSessionStamp(user),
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
        if (!validOwnerSession(current, token.stamp)) throw new Error('Session expired.');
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
