export { auth as middleware } from "@/auth";

export const config = {
  matcher: ["/((?!login|register|api/auth|api/register|emojis|_next/static|_next/image|favicon.ico).*)"],
};
