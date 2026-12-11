import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3001),
    JWT_SECRET: z.string().min(32),
    ADMIN_EMAIL: z.string().email().optional(),
    ADMIN_PASSWORD: z.string().min(8).optional(),
    DATABASE_URL: z.string().optional(),
    DIRECT_URL: z.string().optional(),
  })
  .refine(
    (env) =>
      (env.ADMIN_EMAIL === undefined) === (env.ADMIN_PASSWORD === undefined),
    { message: "ADMIN_EMAIL and ADMIN_PASSWORD must be set together" },
  );

export interface Config {
  port: number;
  jwtSecret: string;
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

  const env = envSchema.parse(process.env);
  return {
    port: env.PORT,
    jwtSecret: env.JWT_SECRET,
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
    databaseUrl: env.DATABASE_URL,
    directUrl: env.DIRECT_URL,
  };
}
