import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  value === "" ? undefined : value;

const envSchema = z
  .object({
    PORT: z.coerce
      .number()
      .int()
      .positive()
      .default(3001),
    JWT_SECRET: z.string().min(32),
    BOOKING_SIGNING_SECRET: z.string().min(32),
    BOOKING_SIGNING_KEY_VERSION: z.coerce.number().int().positive().default(1),
    ADMIN_EMAIL: z.preprocess(
      emptyToUndefined,
      z.string().email().optional(),
    ),
    ADMIN_PASSWORD: z.preprocess(
      emptyToUndefined,
      z.string().min(8).optional(),
    ),
    DATABASE_URL: z.preprocess(
      emptyToUndefined,
      z.string().optional(),
    ),
    DIRECT_URL: z.preprocess(emptyToUndefined, z.string().optional()),
  })
  .refine(
    (env) =>
      (env.ADMIN_EMAIL === undefined) === (env.ADMIN_PASSWORD === undefined),
    { message: "ADMIN_EMAIL and ADMIN_PASSWORD must be set together" },
  );

export interface Config {
  port: number;
  jwtSecret: string;
  bookingSigningSecret: string;
  bookingSigningKeyVersion: number;
  adminEmail?: string;
  adminPassword?: string;
  databaseUrl?: string;
  directUrl?: string;
}

export function loadConfig(): Config {
  const here = dirname(__filename);
  const candidates = [
    resolve(here, "../../.env"),
    resolve(process.cwd(), ".env"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      loadDotenv({ path: candidate });
    }
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid configuration: ${details}`);
  }
  const env = parsed.data;
  return {
    port: env.PORT,
    jwtSecret: env.JWT_SECRET,
    bookingSigningSecret: env.BOOKING_SIGNING_SECRET,
    bookingSigningKeyVersion: env.BOOKING_SIGNING_KEY_VERSION,
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
    databaseUrl: env.DATABASE_URL,
    directUrl: env.DIRECT_URL,
  };
}
