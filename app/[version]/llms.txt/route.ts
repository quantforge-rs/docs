import { llmsIndex, textResponse } from "@/lib/llms";
import { versions } from "@/lib/source";

export const dynamicParams = false;

export function generateStaticParams() {
  return versions.map(({ name }) => ({ version: name }));
}

export async function GET(_: Request, { params }: RouteContext<"/[version]/llms.txt">) {
  return textResponse(llmsIndex((await params).version), "plain");
}
