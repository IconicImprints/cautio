export const site = {
  name: "Cautio",
  description:
    "Cautio collects the auth and security events your server sends, flags repeated failed logins, and lets you ban users. Your app checks one endpoint to enforce it.",
  // Canonical origin. Override with SITE_URL at deploy time.
  url: process.env.SITE_URL ?? "https://cautio.dev",
  indexable: process.env.SITE_INDEXABLE === "true",
  githubUrl: "https://github.com/IconicImprints/cautio",
} as const;

export const navLinks = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Limits", href: "#limits" },
  { label: "Pricing", href: "#pricing" },
] as const;

export const footerLinks = {
  product: [
    { label: "Features", href: "/#features" },
    { label: "How it works", href: "/#how-it-works" },
    { label: "Limits", href: "/#limits" },
    { label: "Pricing", href: "/#pricing" },
  ],
  project: [
    { label: "GitHub", href: site.githubUrl },
    {
      label: "License",
      href: `${site.githubUrl}/blob/main/LICENSE`,
    },
    {
      label: "Security policy",
      href: `${site.githubUrl}/blob/main/SECURITY.md`,
    },
  ],
  account: [
    { label: "Sign in", href: "/login" },
    { label: "Start free", href: "/signup" },
  ],
} as const;
