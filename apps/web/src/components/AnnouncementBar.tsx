import { site } from "@/content/site";

export function AnnouncementBar() {
  return (
    <div
      role="region"
      aria-label="Announcement"
      className="flex h-11 items-center justify-center bg-white px-4"
    >
      <a
        href={site.githubUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 text-[15px] text-ink transition-opacity duration-150 hover:opacity-70"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-ink"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="44 13"
            transform="rotate(38 12 12)"
          />
          <circle cx="12" cy="12" r="2.6" fill="currentColor" />
        </svg>
        Cautio is free and open source
        <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
