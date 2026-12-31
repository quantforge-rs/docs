import { llmsFull, textResponse } from "@/lib/llms";
import { latest } from "@/lib/source";

export const dynamic = "force-static";

export async function GET() {
  return textResponse(await llmsFull(latest.name), "plain");
}
