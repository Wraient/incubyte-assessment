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
    description: "A candlelit evening of modern jazz in an intimate club room. The quartet works through standards and two original pieces written for this season, with a short spoken introduction between sets so first-time listeners can follow along.",
    agenda: [{time:"18:30",label:"Doors and seating"},{time:"19:00",label:"Opening set"},{time:"19:45",label:"Interval"},{time:"20:00",label:"Second set"},{time:"21:00",label:"Encore and close"}],
    terms: "Entry needs a booking reference checked at the door. Seating is general admission, so arrive early for the best rows. Latecomers are seated between songs. Flash photography is not permitted.",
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
    description: "A hands-on workshop for builders shipping their first AI feature. You bring a laptop and leave with a working prototype: we cover scoping a model task, wiring a small API loop, and evaluating outputs before anything reaches users.",
    agenda: [{time:"09:30",label:"Registration and coffee"},{time:"10:00",label:"Framing the problem"},{time:"11:00",label:"Build sprint one"},{time:"13:00",label:"Lunch"},{time:"14:00",label:"Build sprint two"},{time:"16:00",label:"Demos and feedback"},{time:"17:00",label:"Close"}],
    terms: "Bring a laptop with a modern browser. Workshop materials and API credits for the exercises are included in the ticket price. Places are transferable to a colleague.",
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
    description: "The premiere screening of this year's festival pick, presented in the grand auditorium with an introduction from the director and a short audience conversation afterwards.",
    agenda: [{time:"17:30",label:"Doors and ticket check"},{time:"18:00",label:"Director introduction"},{time:"18:15",label:"Film screening"},{time:"20:15",label:"Audience conversation"},{time:"21:00",label:"Close"}],
    terms: "Please silence phones before the screening. Late seating pauses until a natural break in the film. The conversation after the screening is recorded for the festival archive.",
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
    description: "A slow Sunday market along the river: farm stalls, bakers, flower growers, and a small stage with acoustic sets through the morning. Free entry, dogs on leads welcome.",
    agenda: [{time:"07:30",label:"Stalls open"},{time:"09:00",label:"Acoustic set one"},{time:"10:30",label:"Acoustic set two"},{time:"12:00",label:"Market closes"}],
    terms: "The market is outdoors and runs rain or shine. Card payment is accepted by most stalls, but bring cash for small purchases. Dogs must stay on a lead.",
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
    description: "Monthly community meetup for engineers in Pune: two short talks, a lightning round of project updates, and open networking. Newcomers are matched with a host at the door so nobody stands alone.",
    agenda: [{time:"16:30",label:"Check-in and networking"},{time:"17:00",label:"Talk one"},{time:"17:35",label:"Talk two"},{time:"18:10",label:"Lightning updates"},{time:"18:45",label:"Open networking"},{time:"19:30",label:"Close"}],
    terms: "Entry needs a booking reference or a walk-up seat if one remains. Talks are recorded and published later; slides are shared with attendees.",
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
      if (!existing.description) {
        await prisma.event.update({
          where: { id: existing.id },
          data: {
            description: demo.description,
            agenda: demo.agenda,
            terms: demo.terms,
          },
        });
        console.log(`backfilled details for ${demo.code}`);
      } else {
        console.log(`skip ${demo.code} (already exists)`);
      }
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
