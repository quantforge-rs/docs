import { llmsIndex, textResponse } from "@/lib/llms";
import { latest } from "@/lib/source";

export const dynamic = "force-static";

export function GET() {
  return textResponse(llmsIndex(latest.name), "plain");
}
