import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";

const items = [
  { label: "Overview", href: "/overview", active: true },
  { label: "Events", href: "/events" },
  { label: "Users", href: "/users" },
];

function renderShell() {
  return render(
    <AppShell navItems={items} projectSwitcher={<span>Example project</span>}>
      <p>Main content</p>
    </AppShell>,
  );
}

describe("AppShell", () => {
  it("marks the active nav item with aria-current", () => {
    renderShell();
    const links = screen.getAllByRole("link");
    const overview = links.filter((l) => l.textContent === "Overview");
    expect(overview.length).toBeGreaterThan(0);
    expect(overview[0]?.getAttribute("aria-current")).toBe("page");
    const events = links.filter((l) => l.textContent === "Events");
    expect(events[0]?.getAttribute("aria-current")).toBeNull();
  });

  it("mobile drawer toggles with aria-expanded and Esc closes", async () => {
    renderShell();
    const toggle = screen.getByRole("button", { name: "Open navigation" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{Escape}");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});
