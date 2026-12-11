import type { Express } from "express";
import { createApp } from "./app";
import { loadConfig, type Config } from "./config";
import { prisma } from "./infra/prisma";
import { BcryptHasher, JwtTokenSigner } from "./modules/auth/auth.adapters";
import { AuthService } from "./modules/auth/auth.service";
import { PrismaUserRepository } from "./modules/auth/prisma-user.repository";
import { EventsService } from "./modules/events/events.service";
import { PrismaEventRepository } from "./modules/events/prisma-event.repository";
import { SystemClock } from "./shared/clock";

export interface BuiltApp {
  app: Express;
  authService: AuthService;
  eventsService: EventsService;
  tokenSigner: JwtTokenSigner;
}

export async function buildApp(config: Config = loadConfig()): Promise<BuiltApp> {
  const tokenSigner = new JwtTokenSigner(config.jwtSecret);
  const authService = new AuthService({
    users: new PrismaUserRepository(prisma),
    hasher: new BcryptHasher(),
    tokens: tokenSigner,
  });

  if (config.adminEmail && config.adminPassword) {
    await authService.seedAdmin({
      email: config.adminEmail,
      password: config.adminPassword,
    });
  } else {
    console.warn("ADMIN_EMAIL/ADMIN_PASSWORD not set; admin seed skipped");
  }

  const eventsService = new EventsService({
    events: new PrismaEventRepository(prisma),
    clock: new SystemClock(),
  });

  return {
    app: createApp({ authService, eventsService, tokenSigner }),
    authService,
    eventsService,
    tokenSigner,
  };
}
