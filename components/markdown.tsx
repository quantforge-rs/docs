import defaultComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";

/** A wide table scrolls inside its frame. */
function Table(props: ComponentProps<"table">) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: without the focus, no key scrolls it
    <div className="table-wrap" tabIndex={0}>
      <table {...props} />
    </div>
  );
}

/** The box of a task, which Markdown leaves without a name. */
function Box(props: ComponentProps<"input">) {
  return <input aria-label={props.checked ? "Done" : "Not done"} {...props} />;
}

/** How the elements of a page's Markdown are rendered. */
export const components: MDXComponents = {
  ...defaultComponents,
  // from its own address, where the optimizer of Next.js would refuse it
  img: "img",
  input: Box,
  table: Table,
};
