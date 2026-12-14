import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// RTL does not auto-cleanup when vitest globals are disabled.
afterEach(cleanup);

// jsdom does not implement HTMLDialogElement.showModal/close or Escape-to-close.
if (typeof HTMLDialogElement !== "undefined") {
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      this.open = true;
    };
  }
  if (typeof HTMLDialogElement.prototype.close !== "function") {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.open = false;
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document
        .querySelectorAll("dialog[open]")
        .forEach((d) => (d as HTMLDialogElement).close());
    }
  });
}
