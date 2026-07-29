export function mainUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_MAIN_URL ?? ""}${path}`;
}

export function profileUrl(userId: string): string {
  return mainUrl(`/users/${userId}`);
}
