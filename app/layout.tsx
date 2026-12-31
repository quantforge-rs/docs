import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { Analytics } from "@/components/analytics";
import { Search } from "@/components/search";
import { siteUrl } from "@/lib/site";
import { latest, versions } from "@/lib/source";
import "./global.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: "QuantForge documentation", template: "%s — QuantForge docs" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`antialiased ${sans.variable} ${mono.variable}`}
    >
      <body className="flex min-h-screen flex-col">
        <RootProvider
          theme={{ defaultTheme: "dark", hotKey: false }}
          search={{
            SearchDialog: Search,
            options: {
              tags: versions.map(({ name }) => ({ name, value: name })),
              defaultTag: latest.name,
            },
          }}
        >
          {children}
        </RootProvider>
        <Analytics />
      </body>
    </html>
  );
}
