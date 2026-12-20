import dotenv from 'dotenv';
import { z } from 'zod';

export const logLevelSchema = z.enum(['debug', 'info', 'warn', 'error', 'silent']);
export type LogLevel = z.infer<typeof logLevelSchema>;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce
    .number({ invalid_type_error: 'PORT must be a valid number' })
    .int('PORT must be an integer')
    .min(1, 'PORT must be between 1 and 65535')
    .max(65535, 'PORT must be between 1 and 65535')
    .default(4000),
  MONGODB_URI: z
    .string({ required_error: 'MONGODB_URI is required' })
    .trim()
    .min(1, 'MONGODB_URI cannot be empty')
    .refine(
      (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    ),
  CLIENT_ORIGIN: z
    .string()
    .trim()
    .min(1, 'CLIENT_ORIGIN cannot be empty')
    .default('http://localhost:5173'),
  LOG_LEVEL: logLevelSchema.default('info'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).optional(),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validates a raw environment dictionary against the server configuration schema.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formattedErrors = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${formattedErrors}`);
  }

  return result.data;
}

/**
 * Loads environment variables from `.env` (if present) and validates `process.env`.
 */
export function loadEnv(): EnvConfig {
  dotenv.config();
  return parseEnv(process.env);
}
