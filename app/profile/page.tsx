import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { SessionProvider } from "next-auth/react";
import { prisma } from "@/lib/db";
import ProfileClient from "@/components/ProfileClient";
import type { Gender, UserProfile } from "@/lib/types";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      avatarUrl: true,
      bio: true,
      gender: true,
      birthday: true,
      region: true,
      lastSeenAt: true,
      createdAt: true,
    },
  });
  if (!user) redirect("/login");

  const profile: UserProfile = {
    ...user,
    gender: user.gender as Gender | null,
    birthday: user.birthday ? user.birthday.toISOString().slice(0, 10) : null,
    lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };

  return (
    <SessionProvider>
      <ProfileClient initial={profile} />
    </SessionProvider>
  );
}
