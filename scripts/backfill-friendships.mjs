import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const dms = await prisma.conversation.findMany({
  where: { type: "dm" },
  include: { members: { select: { userId: true, joinedAt: true } } },
});

let created = 0;
let skipped = 0;

for (const dm of dms) {
  if (dm.members.length !== 2) continue;
  const [a, b] = dm.members.map((m) => m.userId).sort();
  const pairKey = `${a}:${b}`;
  const existing = await prisma.friendship.findUnique({ where: { pairKey } });
  if (existing) {
    skipped++;
    continue;
  }
  await prisma.friendship.create({
    data: {
      requesterId: a,
      addresseeId: b,
      status: "accepted",
      pairKey,
      respondedAt: new Date(),
    },
  });
  created++;
}

console.log(`backfill done: ${created} friendships created, ${skipped} already existed`);
await prisma.$disconnect();
