import { expect, test } from "@playwright/test";
import { closeDevNotice, devNotice } from "./dev-notice";

// Popups are Radix dialogs: focus moves inside, Esc closes, focus returns to the opener.
test("maintenance sign-in popup works with the keyboard", async ({ page }) => {
  await page.goto("/maintenance");
  await page.waitForLoadState("networkidle");
  const opener = page.getByRole("button", { name: "Sign in" });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Admin sign in" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Admin ID" })).toBeFocused();
  await expect(dialog.getByRole("checkbox", { name: "Stay signed in for 30 days" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("homepage does not show the under-development popup", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(devNotice(page)).toHaveCount(0);
});

test("header Our services menu opens with the keyboard and lists its links", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone header uses the side menu instead");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);
  const trigger = page.getByRole("navigation").getByRole("button", { name: "Our services" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Our services" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Airport transfer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("chat window opens, closes with Esc and returns focus to the chat button", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);
  const launcher = page.getByRole("button", { name: "How can Waydidi help you?" });
  await launcher.click();
  const chat = page.getByRole("dialog", { name: "How can Waydidi help you?" });
  await expect(chat).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await expect(launcher).toBeFocused();
});

test("no chat button on the sign-in page", async ({ page }) => {
  await page.goto("/account/sign-in");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Welcome!" })).toBeVisible();
  await expect(page.getByRole("button", { name: "How can Waydidi help you?" })).toHaveCount(0);
});
