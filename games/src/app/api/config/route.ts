import { NextResponse } from "next/server";
import { aiConfigured } from "@/games/doudizhu/ai-bot";

export function GET() {
  return NextResponse.json({ aiBot: aiConfigured() });
}
