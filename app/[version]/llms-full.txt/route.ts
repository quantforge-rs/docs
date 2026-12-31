import { llmsFull, textResponse } from "@/lib/llms";
import { versions } from "@/lib/source";

export const dynamicParams = false;

export function generateStaticParams() {
  return versions.map(({ name }) => ({ version: name }));
}

export async function GET(
  _: Request,
  { params }: RouteContext<"/[version]/llms-full.txt">,
) {
  return textResponse(await llmsFull((await params).version), "plain");
}
