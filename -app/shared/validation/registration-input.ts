import { z } from 'zod';

const password = z.string().min(12).refine(value => Buffer.byteLength(value) <= 72, 'Password is too long for secure hashing.');

export const ownerRegistrationInput = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.email().trim().max(254).transform(value => value.toLowerCase()),
  password,
}).strict();

export const employeeRegistrationInput = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.email().trim().max(254).transform(value => value.toLowerCase()),
  password,
}).strict();
