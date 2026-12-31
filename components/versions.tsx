import Link from "next/link";
import { latest, versions } from "@/lib/source";

function about(version: string) {
  if (version === "next")
    return (
      <>
        What is on <code>main</code>, newer than any release.
      </>
    );
  if (version === latest.name)
    return (
      <>
        What <code>cargo install quantforge</code> gives.
      </>
    );
  return "For an installation that has not been updated.";
}

/** Every version, with what it is in two lines. */
export function Versions() {
  return (
    <nav aria-label="Versions">
      <ul className="divide-y rounded-lg border bg-fd-card text-sm">
        {versions.map(({ name, description, url }) => (
          <li key={name}>
            <Link href={url} className="block px-4 py-3 hover:bg-fd-accent">
              <span className="flex items-baseline justify-between gap-4">
                <span className="font-mono font-medium">{name}</span>
                <span className="text-fd-muted-foreground">{description}</span>
              </span>
              <span className="text-fd-muted-foreground">{about(name)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
