import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeBlock } from "./CodeBlock";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CodeBlock", () => {
  it("copies code to clipboard and shows copied state", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<CodeBlock code="echo hello" />);
    const btn = screen.getByRole("button", { name: "Copy code" });
    await userEvent.click(btn);
    expect(writeText).toHaveBeenCalledWith("echo hello");
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Copy code — copied" }),
      ).toBeTruthy();
    });
  });
});
