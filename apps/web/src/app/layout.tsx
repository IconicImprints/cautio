import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { site } from "@/content/site";
import { siteServer } from "@/content/site.server";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteServer.url),
  title: {
    default: "Cautio: Security monitoring and moderation for developers",
    template: "%s — Cautio",
  },
  description: site.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: siteServer.url,
    siteName: "Cautio",
    title: "Cautio",
    description: site.description,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Cautio landing page hero: security monitoring dashboard preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Cautio",
    description: site.description,
    images: ["/og-image.png"],
  },
  robots: siteServer.indexable
    ? { index: true, follow: true }
    : { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
      suppressHydrationWarning
      data-scroll-behavior="smooth"
    >
      <body className="flex min-h-full flex-col bg-base text-fg">
        {/* Marks JS as enabled so scroll-reveal can hide content progressively.
            With JS disabled the .reveal styles never apply and content is visible. */}
        <script
          dangerouslySetInnerHTML={{
            __html: "document.documentElement.classList.add('js')",
          }}
        />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-raised focus:px-4 focus:py-2 focus:text-sm focus:text-fg"
        >
          Skip to content
        </a>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
