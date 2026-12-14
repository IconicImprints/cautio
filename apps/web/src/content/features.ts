export type Feature = {
  title: string;
  description: string;
  // Anchor target for the "See how it works" link — must be a real section id.
  href: string;
  // Key of the inline mini-illustration rendered by FeatureArt.
  art: "events" | "users" | "alerts" | "keys" | "audit" | "enforcement";
  // Row 1 cards are tall, row 2 cards shorter.
  tall: boolean;
  // Optional warm tint for the inner visual panel.
  tint?: boolean;
};

export const features: Feature[] = [
  {
    title: "Events",
    description:
      "The events your server sends: logins, failed logins, signups and suspicious activity, stored and filterable.",
    href: "#product",
    art: "events",
    tall: true,
  },
  {
    title: "Users and bans",
    description:
      "Users sync from your events. Ban, temporarily ban, or unban with a reason. Your app checks one endpoint to enforce it.",
    href: "#product",
    art: "users",
    tall: true,
  },
  {
    title: "Alerts",
    description:
      "Repeated failed logins raise an alert. You choose the threshold and the window.",
    href: "#product",
    art: "alerts",
    tall: true,
  },
  {
    title: "API keys",
    description:
      "Secret keys are shown once and stored hashed. Rotate or revoke at any time.",
    href: "#how-it-works",
    art: "keys",
    tall: false,
  },
  {
    title: "Audit log",
    description:
      "Every key change and moderation action is recorded with who did it and when.",
    href: "#product",
    art: "audit",
    tall: false,
  },
  {
    title: "Enforcement",
    description:
      "Cautio cannot block users on its own. Your app calls the user-status endpoint and enforces the ban itself.",
    href: "#how-it-works",
    art: "enforcement",
    tall: false,
    tint: true,
  },
];
