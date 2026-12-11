import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function inDays(days: number, hourUtc: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

const demoEvents = [
  {
    code: "DEMO-001",
    name: "Jazz Night",
    venue: "Blue Room",
    category: "music",
    startsAt: inDays(3, 19),
    priceCents: 1500,
    capacity: 100,
    seatsAvailable: 100,
  },
  {
    code: "DEMO-002",
    name: "AI Builders Workshop",
    venue: "Foundry Hall",
    category: "workshop",
    startsAt: inDays(5, 10),
    priceCents: 4900,
    capacity: 40,
    seatsAvailable: 40,
  },
  {
    code: "DEMO-003",
    name: "Indie Film Premiere",
    venue: "Grand Cinema",
    category: "film",
    startsAt: inDays(7, 18),
    priceCents: 2000,
    capacity: 200,
    seatsAvailable: 0,
  },
  {
    code: "DEMO-004",
    name: "Sunday Farmers Market",
    venue: "Riverside Park",
    category: "market",
    startsAt: inDays(2, 8),
    priceCents: 0,
    capacity: 500,
    seatsAvailable: 500,
  },
  {
    code: "DEMO-005",
    name: "Pune Tech Meetup",
    venue: "Innovation Hub",
    category: "tech",
    startsAt: inDays(10, 17),
    priceCents: 999,
    capacity: 80,
    seatsAvailable: 73,
  },
];

async function main(): Promise<void> {
  const rawEmail = process.env.ADMIN_EMAIL;
  if (!rawEmail) {
    throw new Error("ADMIN_EMAIL must be set to seed demo events");
  }
  const adminEmail = rawEmail.trim().replace(/^["']|["']$/g, "");
  const admin = await prisma.user.findFirst({
    where: { email: { equals: adminEmail, mode: "insensitive" } },
  });
  if (!admin) {
    throw new Error(
      "Admin user not found. Start the server once with ADMIN_EMAIL and ADMIN_PASSWORD set so it seeds the admin, then run the seed again.",
    );
  }

  for (const demo of demoEvents) {
    const existing = await prisma.event.findUnique({
      where: { code: demo.code },
    });
    if (existing) {
      console.log(`skip ${demo.code} (already exists)`);
      continue;
    }
    await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: { ...demo, createdById: admin.id },
      });
      await tx.eventPriceHistory.create({
        data: {
          eventId: event.id,
          priceCents: demo.priceCents,
          effectiveFrom: new Date(),
          effectiveTo: null,
          changedById: admin.id,
        },
      });
    });
    console.log(`created ${demo.code}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
