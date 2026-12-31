import { redirect } from "next/navigation";
import { latest } from "@/lib/source";

export default function Home() {
  redirect(latest.url);
}
