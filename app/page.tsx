import { auth } from "@/auth";
import { redirect } from "next/navigation";
import ChatApp from "@/components/ChatApp";

export default async function Home() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <ChatApp
      me={{
        id: session.user.id,
        name: session.user.name ?? "我",
        avatarUrl: session.user.image ?? null,
      }}
    />
  );
}
