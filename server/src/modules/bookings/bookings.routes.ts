import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/auth.middleware";
import type { TokenSigner } from "../auth/auth.port";
import type { BookingsService } from "./bookings.service";

const bookSchema = z.object({
  tickets: z.number().int().positive().max(1_000_000),
});

const idParamSchema = z.object({ id: z.string().uuid() });

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function wrap(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

export function createEventBookingRouter(
  service: BookingsService,
  tokens: TokenSigner,
): Router {
  const router = Router();

  router.post(
    "/:id/book",
    requireAuth(tokens),
    wrap(async (req, res) => {
      const input = bookSchema.parse(req.body);
      const { id } = idParamSchema.parse(req.params);
      const booking = await service.book(req.user!.sub, id, input.tickets);
      res.status(201).json(booking);
    }),
  );

  return router;
}

export function createBookingsRouter(
  service: BookingsService,
  tokens: TokenSigner,
): Router {
  const router = Router();

  router.get(
    "/me",
    requireAuth(tokens),
    wrap(async (req, res) => {
      res.json(await service.listMine(req.user!.sub));
    }),
  );

  router.post(
    "/:id/cancel",
    requireAuth(tokens),
    wrap(async (req, res) => {
      const { id } = idParamSchema.parse(req.params);
      res.json(await service.cancel(req.user!.sub, id));
    }),
  );

  return router;
}
