import { NextResponse } from "next/server";
import { aiConfigured } from "@/games/doudizhu/ai-bot";
import { aiConfigured as spyAiConfigured } from "@/games/spy/ai-bot";

export function GET() {
  return NextResponse.json({ aiBot: aiConfigured(), spyAiBot: spyAiConfigured() });
}
