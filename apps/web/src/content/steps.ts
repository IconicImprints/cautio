export type Step = {
  number: string;
  title: string;
  description: string;
  // Short technical label shown inside the hover/focus illustration panel.
  panelLabel: string;
  panelLines: string[];
};

export const steps: Step[] = [
  {
    number: "01",
    title: "Create a project",
    description:
      "Sign up, name a project, and Cautio generates a secret server-side API key. It is shown once and stored hashed.",
    panelLabel: "cautio — new project",
    panelLines: [
      "name    my-app",
      "key     csk_live_9f2c…  shown once",
      "store   hashed",
    ],
  },
  {
    number: "02",
    title: "Add the key to your server",
    description:
      "Set two environment variables on your server. The key is secret and server-side only — never ship it to a browser.",
    panelLabel: ".env",
    panelLines: [
      "CAUTIO_SECRET_KEY=csk_live_…",
      "CAUTIO_API_URL=https://cautio-web.vercel.app",
    ],
  },
  {
    number: "03",
    title: "Send events",
    description:
      "From your server, send auth and security events: logins, failed logins, signups, suspicious activity.",
    panelLabel: "POST /v1/events",
    panelLines: [
      '{ "type": "auth.login_failed",',
      '  "user_id": "user_123",',
      '  "ip": "203.0.113.7" }',
    ],
  },
  {
    number: "04",
    title: "Review and moderate",
    description:
      "Cautio flags repeated failed logins. You review the alert and ban, temporarily ban, or unban the user with a reason.",
    panelLabel: "alert — 5 failed logins in 10 min",
    panelLines: [
      "user_123 · 203.0.113.7",
      "[ ban ]  [ temp ban ]  [ unban ]",
    ],
  },
  {
    number: "05",
    title: "Your app enforces the ban",
    description:
      "Your app calls Cautio's user-status endpoint and enforces the ban itself. Cautio does not block users on its own.",
    panelLabel: "your server",
    panelLines: [
      "const status = await cautio.userStatus(id);",
      "if (status.banned) return deny();",
    ],
  },
];
