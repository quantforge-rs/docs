import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";

// The macro reads these options from the source, so each is written out as a literal.
const bundle = defineDocs({ dir: "fixtures/bundle/pages" });

export const source = loader(bundle.toFumadocsSource(), { baseUrl: "/next" });
