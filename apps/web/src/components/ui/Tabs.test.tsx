import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tabs } from "./Tabs";

const items = [
  { id: "a", label: "Alpha", content: <p>Panel A</p> },
  { id: "b", label: "Beta", content: <p>Panel B</p> },
  { id: "c", label: "Gamma", content: <p>Panel C</p> },
];

describe("Tabs", () => {
  it("selects tab on click and sets aria-selected", async () => {
    render(<Tabs items={items} label="Test tabs" />);
    const beta = screen.getByRole("tab", { name: "Beta" });
    await userEvent.click(beta);
    expect(beta.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Panel B")).toBeTruthy();
  });

  it("arrow keys move selection and focus", async () => {
    render(<Tabs items={items} label="Test tabs" />);
    const alpha = screen.getByRole("tab", { name: "Alpha" });
    alpha.focus();
    await userEvent.keyboard("{ArrowRight}");
    const beta = screen.getByRole("tab", { name: "Beta" });
    expect(document.activeElement).toBe(beta);
    expect(beta.getAttribute("aria-selected")).toBe("true");
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(alpha);
    expect(alpha.getAttribute("aria-selected")).toBe("true");
  });

  it("Home and End jump to first/last", async () => {
    render(<Tabs items={items} label="Test tabs" />);
    screen.getByRole("tab", { name: "Alpha" }).focus();
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Gamma" }));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Alpha" }));
  });
});
