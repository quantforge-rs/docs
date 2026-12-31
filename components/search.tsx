"use client";

import type { DefaultSearchDialogProps } from "fumadocs-ui/components/dialog/search-default";
import { usePathname } from "next/navigation";
import { lazy } from "react";

const Dialog = lazy(() => import("fumadocs-ui/components/dialog/search-default"));

/**
 * The search of the version that is being read, with the others of `tags` to choose from.
 * Where none is read, as on some pages that are not found, it is that of `defaultTag`.
 */
export function Search({ tags = [], defaultTag, ...props }: DefaultSearchDialogProps) {
  const [, version] = usePathname().split("/");
  const read = tags.find(({ value }) => value === version);
  return <Dialog {...props} tags={tags} defaultTag={read?.value ?? defaultTag} />;
}
