export type Feature = {
  title: string;
  description: string;
  // Key of the inline SVG illustration rendered by FeatureCard.
  art: "events" | "users" | "bans" | "alerts" | "keys" | "audit";
};

export const features: Feature[] = [
  {
    title: "Events",
    description:
      "The events your server sends: logins, failed logins, signups and suspicious activity, stored and filterable.",
    art: "events",
  },
  {
    title: "Users",
    description:
      "Users sync from your events. Search by email or ID, see status and activity history.",
    art: "users",
  },
  {
    title: "Bans",
    description:
      "Ban, temporarily ban, or unban with a reason. Your app checks one endpoint to enforce it.",
    art: "bans",
  },
  {
    title: "Alerts",
    description:
      "Repeated failed logins raise an alert. You choose the threshold and the window.",
    art: "alerts",
  },
  {
    title: "API keys",
    description:
      "Secret keys are shown once and stored hashed. Rotate or revoke at any time.",
    art: "keys",
  },
  {
    title: "Audit log",
    description:
      "Every key change and moderation action is recorded with who did it and when.",
    art: "audit",
  },
];
