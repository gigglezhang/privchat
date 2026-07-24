import { auth } from "@/auth";
import { redirect } from "next/navigation";
import PublicProfileClient from "@/components/PublicProfileClient";

export default async function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { id } = await params;
  return <PublicProfileClient userId={id} />;
}
