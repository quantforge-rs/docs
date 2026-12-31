import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { cardSize } from "@/lib/site";

// The card of a page on quantforge.rs: the kind `page` in `scripts/brand.mts` of
// quantforge-rs/website, as of its commit 473be994f4e11953fae2aa6936a8fa2aabf0b4d7, with its
// texts held to the lines there is room for. `brand/` has the logo and the fonts it is set in,
// as of commit b7f77245c93339f03613b1988d9558dfbc02fab6. A change is made there first.
const color = {
  graphite900: "#15171a",
  graphite800: "#23272c",
  graphite600: "#474e57",
  graphite300: "#b3b9c0",
  graphite100: "#eceef0",
  copper400: "#e8874d",
};

const asset = (file: string) => readFile(join(process.cwd(), "brand", file));
const fonts = [
  { name: "Geist", data: await asset("Geist-400.ttf"), weight: 400 as const },
  { name: "Geist", data: await asset("Geist-600.ttf"), weight: 600 as const },
  { name: "Geist Mono", data: await asset("GeistMono-500.ttf"), weight: 500 as const },
];

const dataUri = (svg: string | Buffer) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const logo = { src: dataUri(await asset("logo-on-dark.svg")), width: 291, height: 52 };
const grid = { src: dataUri(gridSvg(cardSize)), ...cardSize };
const chartSize = { width: 320, height: 180 };
const chart = { src: dataUri(chartSvg(chartSize)), ...chartSize };

interface Card {
  /** The line over the title. */
  eyebrow: string;
  title: string;
  subtitle: string;
  /** The page's address. */
  footer: string;
}

/** Draws the social card of a page. */
export function card({ eyebrow, title, subtitle, footer }: Card): ImageResponse {
  const size = titleSize(title);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        backgroundColor: color.graphite900,
        color: color.graphite100,
        fontFamily: "Geist",
      }}
    >
      <Art {...grid} style={{ position: "absolute", top: 0, left: 0 }} />
      <Art {...chart} style={{ position: "absolute", right: 72, bottom: 112 }} />
      <div
        style={{
          position: "absolute",
          top: 64,
          right: 72,
          bottom: 56,
          left: 72,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Art {...logo} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            justifyContent: "center",
            maxWidth: 700,
          }}
        >
          <div
            style={{
              fontFamily: "Geist Mono",
              fontWeight: 500,
              fontSize: 20,
              color: color.copper400,
              marginBottom: 22,
            }}
          >
            {eyebrow}
          </div>
          <div
            style={{
              display: "block",
              lineClamp: 3,
              fontSize: size,
              fontWeight: 600,
              letterSpacing: -0.025 * size,
              lineHeight: 1.08,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div
              style={{
                display: "block",
                lineClamp: 3,
                fontSize: 26,
                lineHeight: 1.4,
                color: color.graphite300,
                marginTop: 22,
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
        <div
          style={{
            fontFamily: "Geist Mono",
            fontWeight: 500,
            fontSize: 20,
            color: color.graphite300,
          }}
        >
          {footer}
        </div>
      </div>
    </div>,
    { ...cardSize, fonts },
  );
}

function Art(props: React.ComponentProps<"img">) {
  // biome-ignore lint/performance/noImgElement: it is drawn into an image, not into a page
  return <img alt="" {...props} />;
}

function titleSize(title: string): number {
  if (title.length <= 28) return 76;
  if (title.length <= 56) return 64;
  // one step more than there: a page here can have a longer title than an article
  return title.length <= 70 ? 56 : 48;
}

/** Grid paper that fades in from the left, so the text is on a clean surface. */
function gridSvg({ width, height }: { width: number; height: number }): string {
  let lines = "";
  for (let x = 48; x < width; x += 48)
    lines += `<line x1="${x}" y1="0" x2="${x}" y2="${height}"/>`;
  for (let y = 48; y < height; y += 48)
    lines += `<line x1="0" y1="${y}" x2="${width}" y2="${y}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${width}" y2="0"><stop offset="0.3" stop-color="${color.graphite800}" stop-opacity="0"/><stop offset="0.85" stop-color="${color.graphite800}"/></linearGradient></defs><g stroke="url(#f)" stroke-width="1">${lines}</g></svg>`;
}

/** Candles that illustrate, and are no market's: hollow bodies with a line of the closes. */
function chartSvg({ width, height }: { width: number; height: number }): string {
  const candles = [
    [50, 54, 48, 53],
    [53, 55, 50, 51],
    [51, 52, 46, 47],
    [47, 50, 45, 49],
    [49, 56, 48, 55],
    [55, 58, 53, 57],
    [57, 57, 51, 52],
    [52, 54, 50, 53],
    [53, 60, 52, 59],
    [59, 62, 57, 61],
    [61, 61, 55, 56],
    [56, 59, 55, 58],
    [58, 64, 57, 63],
    [63, 66, 61, 62],
    [62, 63, 58, 60],
    [60, 67, 59, 66],
    [66, 70, 65, 69],
    [69, 69, 63, 64],
    [64, 68, 63, 67],
    [67, 73, 66, 72],
  ];
  const [low, high] = [44, 74];
  const step = width / candles.length;
  const x = (i: number) => i * step + step / 2;
  const y = (price: number) => 6 + ((high - price) / (high - low)) * (height - 12);
  const bodies = candles.map(([o, h, l, c], i) => {
    const tall = Math.max(2, Math.abs(y(o) - y(c)));
    return `<line x1="${x(i)}" y1="${y(h)}" x2="${x(i)}" y2="${y(l)}"/><rect x="${x(i) - step * 0.3}" y="${y(Math.max(o, c))}" width="${step * 0.6}" height="${tall}" rx="1.5"/>`;
  });
  const closes = candles.map(([, , , c], i) => `${x(i)},${y(c)}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g stroke="${color.graphite600}" stroke-width="1.6" fill="${color.graphite900}">${bodies.join("")}</g><polyline points="${closes.join(" ")}" fill="none" stroke="${color.copper400}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
