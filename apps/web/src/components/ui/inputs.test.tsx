import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input, Textarea, Select } from "./inputs";

describe("Input error wiring", () => {
  it("sets aria-invalid and aria-describedby to the error", () => {
    render(<Input label="Key" error="This key was revoked." />);
    const input = screen.getByLabelText("Key");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const errorId = input.getAttribute("aria-describedby");
    expect(errorId).toBeTruthy();
    const errorEl = document.getElementById(errorId!);
    expect(errorEl?.textContent).toBe("This key was revoked.");
    expect(errorEl?.getAttribute("role")).toBe("alert");
  });

  it("wires hint via aria-describedby when no error", () => {
    render(<Input label="Name" hint="Shown to your team." />);
    const input = screen.getByLabelText("Name");
    const hintId = input.getAttribute("aria-describedby");
    expect(document.getElementById(hintId!)?.textContent).toBe(
      "Shown to your team.",
    );
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });
});

describe("Textarea and Select", () => {
  it("textarea renders with label", () => {
    render(<Textarea label="Note" />);
    expect(screen.getByLabelText("Note")).toBeTruthy();
  });

  it("select renders options", () => {
    render(
      <Select label="Severity" defaultValue="all">
        <option value="all">All</option>
        <option value="critical">Critical</option>
      </Select>,
    );
    const select = screen.getByLabelText("Severity") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.options.length).toBe(2);
  });
});
