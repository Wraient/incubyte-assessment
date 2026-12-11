import type { Express } from "express";
import { createApp } from "./app";
import { loadConfig, type Config } from "./config";
import { prisma as singletonPrisma } from "./infra/prisma";
import { PrismaClient } from "@prisma/client";
import { BcryptHasher, JwtTokenSigner } from "./modules/auth/auth.adapters";
import { AuthService } from "./modules/auth/auth.service";
import { PrismaUserRepository } from "./modules/auth/prisma-user.repository";
import { BookingsService } from "./modules/bookings/bookings.service";
import { HmacBookingSigner } from "./modules/bookings/hmac-signer";
import { PrismaBookingRepository } from "./modules/bookings/prisma-booking.repository";
import { EventsService } from "./modules/events/events.service";
import { PrismaEventRepository } from "./modules/events/prisma-event.repository";
import { SystemClock } from "./shared/clock";

export interface BuiltApp {
  app: Express;
  authService: AuthService;
  eventsService: EventsService;
  bookingsService: BookingsService;
  tokenSigner: JwtTokenSigner;
}

export async function buildApp(config: Config = loadConfig()): Promise<BuiltApp> {
  const prisma = config.databaseUrl
    ? new PrismaClient({ datasources: { db: { url: config.databaseUrl } } })
    : singletonPrisma;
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

  const clock = new SystemClock();
  const eventRepository = new PrismaEventRepository(prisma);
  const eventsService = new EventsService({
    events: eventRepository,
    clock,
  });
  const bookingSigner = new HmacBookingSigner(
    { [config.bookingSigningKeyVersion]: config.bookingSigningSecret },
    config.bookingSigningKeyVersion,
  );
  const bookingsService = new BookingsService({
    events: eventRepository,
    bookings: new PrismaBookingRepository(prisma, bookingSigner),
    signer: bookingSigner,
    clock,
  });

  return {
    app: createApp({ authService, eventsService, bookingsService, tokenSigner }),
    authService,
    eventsService,
    bookingsService,
    tokenSigner,
  };
}
