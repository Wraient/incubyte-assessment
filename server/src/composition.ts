import type { Express } from "express";
import { createApp } from "./app";
import { loadConfig, type Config } from "./config";
import { prisma } from "./infra/prisma";
import { BcryptHasher, JwtTokenSigner } from "./modules/auth/auth.adapters";
import { AuthService } from "./modules/auth/auth.service";
import { PrismaUserRepository } from "./modules/auth/prisma-user.repository";

export interface BuiltApp {
  app: Express;
  authService: AuthService;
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
  }

  return {
    app: createApp({ authService }),
    authService,
    tokenSigner,
  };
}
