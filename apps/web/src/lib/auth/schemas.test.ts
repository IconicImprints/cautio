import { describe, expect, it } from "vitest";
import {
  emailSchema,
  onboardingSchema,
  passwordSchema,
  projectNameSchema,
  resetPasswordSchema,
  signupSchema,
} from "./schemas";

describe("emailSchema", () => {
  it("trims, lowercases, and validates", () => {
    expect(emailSchema.parse("  User@Example.COM ")).toBe(
      "user@example.com",
    );
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
    expect(emailSchema.safeParse(`${"a".repeat(250)}@x.co`).success).toBe(
      false,
    );
  });
});

describe("passwordSchema", () => {
  it("enforces min 10 chars, letter + digit", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletters").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890").success).toBe(false);
    expect(passwordSchema.safeParse("validPass1").success).toBe(true);
  });

  it("enforces the 72-byte bcrypt limit, not char count", () => {
    // 70 ASCII chars = 70 bytes: ok if it has letter+digit and >=10.
    expect(passwordSchema.safeParse(`a1${"b".repeat(68)}`).success).toBe(
      true,
    );
    // Multi-byte: 40 chars × 2 bytes = 80 bytes > 72.
    const multibyte = `a1${"é".repeat(40)}`;
    expect(multibyte.length).toBeLessThanOrEqual(72);
    expect(passwordSchema.safeParse(multibyte).success).toBe(false);
    // Exactly at boundary: 'a1' + 35×'é' = 2 + 70 = 72 bytes.
    expect(passwordSchema.safeParse(`a1${"é".repeat(35)}`).success).toBe(
      true,
    );
  });
});

describe("signupSchema", () => {
  it("requires matching confirm password", () => {
    const ok = signupSchema.safeParse({
      email: "a@b.co",
      password: "validPass1",
      confirmPassword: "validPass1",
    });
    expect(ok.success).toBe(true);
    const bad = signupSchema.safeParse({
      email: "a@b.co",
      password: "validPass1",
      confirmPassword: "different1",
    });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.error.issues[0]?.path).toContain("confirmPassword");
    }
  });
});

describe("resetPasswordSchema", () => {
  it("requires matching passwords", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: "validPass1",
        confirmPassword: "nope1234567",
      }).success,
    ).toBe(false);
  });
});

describe("onboarding schemas", () => {
  it("project name trims and bounds 1-60", () => {
    expect(projectNameSchema.parse("  My App  ")).toBe("My App");
    expect(projectNameSchema.safeParse("").success).toBe(false);
    expect(projectNameSchema.safeParse("   ").success).toBe(false);
    expect(projectNameSchema.safeParse("x".repeat(61)).success).toBe(false);
    expect(projectNameSchema.safeParse("x".repeat(60)).success).toBe(true);
  });

  it("environment enum", () => {
    expect(
      onboardingSchema.safeParse({
        name: "App",
        environment: "production",
      }).success,
    ).toBe(true);
    expect(
      onboardingSchema.safeParse({ name: "App", environment: "prod" })
        .success,
    ).toBe(false);
  });
});
