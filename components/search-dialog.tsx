"use client";

import { useSearch } from "fumadocs-ui/components/dialog/search";
import SearchDialog, {
  type DefaultSearchDialogProps,
} from "fumadocs-ui/components/dialog/search-default";
import { useEffect } from "react";
import { capture, EVENTS } from "@/lib/analytics";

/** The last answer that was counted: the dialog opens again with the search it had. */
let counted: unknown;

/**
 * Counts a search that found nothing, and never says what it was for. A reader is still
 * typing until the words have stood for a second.
 */
function CountNothingFound() {
  const { isLoading, error, data } = useSearch();
  const nothing = !isLoading && !error && data?.items.length === 0 ? data : undefined;

  useEffect(() => {
    if (!nothing || nothing === counted) return;
    const timer = setTimeout(() => {
      counted = nothing;
      capture(EVENTS.SEARCH_NO_RESULTS);
    }, 1000);
    return () => clearTimeout(timer);
  }, [nothing]);

  return null;
}

/** The dialog of Fumadocs. Its footer is the place inside it that can read the search. */
export default function Dialog(props: DefaultSearchDialogProps) {
  return <SearchDialog {...props} footer={<CountNothingFound />} />;
}
