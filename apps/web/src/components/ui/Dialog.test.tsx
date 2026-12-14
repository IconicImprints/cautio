import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog, ConfirmDialog } from "./Dialog";

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Example title"
        description="Example description"
      />
    </>
  );
}

describe("Dialog", () => {
  it("opens, moves focus inside, Esc closes, focus returns", async () => {
    render(<DialogHarness />);
    const trigger = screen.getByRole("button", { name: "Open dialog" });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByText("Example title")).toBeTruthy();
    // focus is inside the dialog
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

const confirmMock = vi.fn();

function ConfirmHarness() {
  const [open, setOpen] = useState(false);
  const onConfirm = confirmMock;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open confirm
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={onConfirm}
        title="Ban user?"
        description="Really ban?"
        confirmLabel="Ban user"
      />
      <span data-testid="confirm-count">{confirmMock.mock.calls.length}</span>
    </>
  );
}

describe("ConfirmDialog", () => {
  beforeEach(() => confirmMock.mockClear());

  it("cancel closes without confirming", async () => {
    render(<ConfirmHarness />);
    await userEvent.click(screen.getByRole("button", { name: "Open confirm" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("confirm-count").textContent).toBe("0");
  });

  it("confirm fires onConfirm", async () => {
    render(<ConfirmHarness />);
    await userEvent.click(screen.getByRole("button", { name: "Open confirm" }));
    await userEvent.click(screen.getByRole("button", { name: "Ban user" }));
    expect(screen.getByTestId("confirm-count").textContent).toBe("1");
  });
});
