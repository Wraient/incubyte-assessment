import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import {
  requireAdmin,
  requireAuth,
} from "../auth/auth.middleware";
import type { TokenSigner } from "../auth/auth.port";
import type { Actor, SearchFilters } from "./events.port";
import type { EventsService } from "./events.service";

const dateTime = z.string().datetime({ offset: true }).transform((v) => new Date(v));

const agendaSchema = z
  .array(
    z.object({
      time: z.string().trim().min(1).max(32),
      label: z.string().trim().min(1).max(200),
    }),
  )
  .max(24);

const createSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  venue: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60),
  startsAt: dateTime,
  priceCents: z.number().int().min(0),
  capacity: z.number().int().positive().max(1_000_000),
  seatsAvailable: z.number().int().min(0).max(1_000_000).optional(),
  description: z.string().trim().max(4000).optional(),
  agenda: agendaSchema.optional(),
  terms: z.string().trim().max(4000).optional(),
});

const patchSchema = createSchema
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: "At least one field is required",
  });

const addSeatsSchema = z.object({
  seats: z.number().int().positive().max(1_000_000),
});

const searchSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    venue: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(60).optional(),
    from: dateTime.optional(),
    to: dateTime.optional(),
    minPriceCents: z.coerce.number().int().min(0).optional(),
    maxPriceCents: z.coerce.number().int().min(0).optional(),
  })
  .refine(
    (q) =>
      q.minPriceCents === undefined ||
      q.maxPriceCents === undefined ||
      q.minPriceCents <= q.maxPriceCents,
    { message: "minPriceCents must be <= maxPriceCents" },
  )
  .refine(
    (q) => q.from === undefined || q.to === undefined || q.from <= q.to,
    { message: "from must be <= to" },
  );

const idParamSchema = z.object({ id: z.string().uuid() });

function actorFrom(req: Request): Actor {
  return { userId: req.user!.sub, role: req.user!.role };
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function wrap(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

export function createEventsRouter(
  service: EventsService,
  tokens: TokenSigner,
): Router {
  const router = Router();
  const adminOnly = [requireAuth(tokens), requireAdmin];

  router.get(
    "/",
    wrap(async (_req, res) => {
      res.set("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
      res.json(await service.listUpcoming());
    }),
  );

  router.get(
    "/search",
    wrap(async (req, res) => {
      const query = searchSchema.parse(req.query);
      const filters: SearchFilters = {
        name: query.name,
        venue: query.venue,
        category: query.category,
        from: query.from,
        to: query.to,
        minPriceCents: query.minPriceCents,
        maxPriceCents: query.maxPriceCents,
      };
      res.json(await service.searchEvents(filters));
    }),
  );

  router.post(
    "/",
    ...adminOnly,
    wrap(async (req, res) => {
      const input = createSchema.parse(req.body);
      const event = await service.createEvent(actorFrom(req), {
        ...input,
        seatsAvailable: input.seatsAvailable ?? input.capacity,
      });
      res.status(201).json(event);
    }),
  );

  router.put(
    "/:id",
    ...adminOnly,
    wrap(async (req, res) => {
      const patch = patchSchema.parse(req.body);
      const { id } = idParamSchema.parse(req.params);
      res.json(await service.updateEvent(actorFrom(req), id, patch));
    }),
  );

  router.delete(
    "/:id",
    ...adminOnly,
    wrap(async (req, res) => {
      const { id } = idParamSchema.parse(req.params);
      res.json(await service.deleteEvent(actorFrom(req), id));
    }),
  );

  router.post(
    "/:id/add-seats",
    ...adminOnly,
    wrap(async (req, res) => {
      const input = addSeatsSchema.parse(req.body);
      const { id } = idParamSchema.parse(req.params);
      res.json(await service.addSeats(actorFrom(req), id, input.seats));
    }),
  );

  return router;
}
