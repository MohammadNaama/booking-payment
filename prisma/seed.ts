import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient, SlotStatus } from "../apps/api/src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL must be set before seeding the database.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const seedServices = [
  {
    slug: "technical-discovery",
    name: "جلسة استكشاف تقني",
    description: "رتّب أفكارك التقنية وحدد الخطوة التالية مع مستشار متخصص",
    durationMinutes: 30,
    price: "149.00",
    currency: "AED",
  },
  {
    slug: "architecture-review",
    name: "مراجعة معمارية النظام",
    description: "مراجعة عملية للبنية الحالية وخيارات التوسع المناسبة",
    durationMinutes: 60,
    price: "349.00",
    currency: "AED",
  },
  {
    slug: "product-guidance",
    name: "توجيه المنتج الرقمي",
    description: "حوّل فكرتك إلى أولويات واضحة وخطة تنفيذ قابلة للقياس",
    durationMinutes: 45,
    price: "249.00",
    currency: "AED",
  },
] as const;

async function seed() {
  const services = await Promise.all(
    seedServices.map((service) =>
      prisma.service.upsert({
        where: { slug: service.slug },
        update: { description: service.description },
        create: {
          ...service,
          price: new Prisma.Decimal(service.price),
        },
      }),
    ),
  );

  const now = new Date();
  const firstDay = new Date(now);
  firstDay.setUTCHours(0, 0, 0, 0);

  const slots = services.flatMap((service) => {
    const durationMinutes =
      seedServices.find((seedService) => seedService.slug === service.slug)
        ?.durationMinutes ?? 30;

    return Array.from({ length: 14 }, (_, dayOffset) => {
      const date = new Date(firstDay);
      date.setUTCDate(firstDay.getUTCDate() + dayOffset);

      return [9, 12, 15].map((hour) => {
        const startsAt = new Date(date);
        startsAt.setUTCHours(hour, 0, 0, 0);

        const endsAt = new Date(
          startsAt.getTime() + durationMinutes * 60 * 1000,
        );

        return {
          serviceId: service.id,
          startsAt,
          endsAt,
          status: SlotStatus.AVAILABLE,
        };
      });
    }).flat().filter((slot) => slot.startsAt > now);
  });

  const result = await prisma.availabilitySlot.createMany({
    data: slots,
    skipDuplicates: true,
  });

  console.info(
    `Seeded ${services.length} demo services and ${result.count} new availability slots.`,
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Failed to seed QuickBook demo data:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
