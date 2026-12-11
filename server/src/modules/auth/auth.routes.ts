import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { AuthService } from "./auth.service";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z
    .string()
    .min(8)
    .max(128)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, {
      message: "Password must be at most 72 bytes",
    }),
});

export function createAuthRouter(service: AuthService): Router {
  const router = Router();

  router.post("/register", async (req: Request, res: Response, next) => {
    try {
      const input = credentialsSchema.parse(req.body);
      const result = await service.register(input);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req: Request, res: Response, next) => {
    try {
      const input = credentialsSchema.parse(req.body);
      const result = await service.login(input);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
