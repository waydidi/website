import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

// The header follows Daytrip's proportions: a 76px bar from 640px wide (70px on phones, as before), the logo 112px wide
// (phones keep their own logo, 132px wide, or 100px under 360px), content in a 1160px column, the full menu from
// 1280px and a "Menu" button below that.
test.skip(({ isMobile }) => isMobile, "Sizes are set below; the phone project only repeats the desktop browser");

const geometry = (page: import("@playwright/test").Page) => page.evaluate(() => {
  const box = (element: Element | null) => {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x, w: rect.width, h: rect.height };
  };
  const header = document.querySelector(".public-path-header header");
  const logo = header?.querySelector('[role="img"]') ?? null;
  const visible = (selector: string) => [...(header?.querySelectorAll(selector) ?? [])].filter(element => element.getBoundingClientRect().width > 0);
  return {
    header: box(header),
    logo: box(logo),
    column: document.documentElement.clientWidth,
    menuButton: visible("button[aria-controls=mobile-menu]").map(element => ({ text: (element as HTMLElement).innerText.trim(), ...box(element)! }))[0] ?? null,
    nav: visible("nav > a, nav > button, nav [role=img]").length,
    navText: visible("nav > a, nav > button").map(element => (element as HTMLElement).innerText.trim().replace(/\s+/g, " ")).filter(Boolean),
  };
});

const sizes: Array<[number, number, number, number, boolean]> = [
  // width, height, bar, logo width, full menu
  [1440, 900, 76, 112, true], [1280, 800, 76, 112, true], [1279, 800, 76, 112, false], [1024, 768, 76, 112, false],
  [768, 1024, 76, 112, false], [640, 900, 76, 112, false], [639, 900, 70, 132, false], [390, 844, 70, 132, false], [340, 700, 70, 100, false],
];
for (const [width, height, bar, logo, full] of sizes) {
  test(`header at ${width}px: ${bar}px bar, ${logo}px logo, ${full ? "full menu" : "Menu button"}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/about");
    await expect(page.locator(".public-path-header header")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const g = await geometry(page);
    expect(g.header!.h).toBe(bar);
    expect(Math.round(g.logo!.w)).toBe(logo);
    // Content stays in a 1160px column, centred; below that it keeps 20px of padding.
    expect(Math.round(g.logo!.x)).toBe(Math.max(20, Math.round((g.column - 1160) / 2)));
    if (full) {
      expect(g.menuButton).toBeNull();
      // The same four items, in the same order, as Daytrip's header; the rest moved to the phone menu and the footer.
      expect(g.navText.slice(0, 4)).toEqual(["Our services", "Our destinations", "Travel agents & B2B", "Become a driver"]);
      for (const gone of ["Check your booking", "Travel guides", "About Waydidi"]) expect(g.navText).not.toContain(gone);
    } else {
      expect(g.menuButton?.text).toBe("Menu");
      expect(g.menuButton!.h).toBe(40);
      expect(g.navText).toEqual([]);
    }
  });
}

test("the homepage header over the hero has the trimmed overlay bar height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);
  expect(await page.locator("header").first().evaluate(element => element.getBoundingClientRect().height)).toBe(69);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator("header").first().evaluate(element => element.getBoundingClientRect().height)).toBe(63);
});

test("the two menus list their items and every item goes to a Waydidi page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/about");
  await page.waitForLoadState("networkidle");
  const nav = page.locator(".public-path-header header").getByRole("navigation");
  await nav.getByRole("button", { name: "Our services" }).click();
  const services = page.getByRole("menu", { name: "Our services" });
  await expect(services.getByRole("menuitem")).toHaveText(["City-to-city transfer", "Airport transfer", "Hourly private driver", "Day trips"]);
  await page.keyboard.press("Escape");
  await nav.getByRole("button", { name: "Travel agents & B2B" }).click();
  const agents = page.getByRole("menu", { name: "Travel agents & B2B" });
  await expect(agents.getByRole("menuitem")).toHaveText(["Log in as travel agent", "Travel agents", "Partners"]);
  await expect(agents.getByRole("menuitem", { name: "Log in as travel agent" })).toHaveAttribute("href", "/agency");
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("link", { name: "Our destinations" })).toHaveAttribute("href", "/destinations");
  await expect(nav.getByRole("link", { name: "Become a driver" })).toHaveAttribute("href", "/drivers");
});

test("the phone menu uses collapsed accordion sections, omits Check your booking, and docks LocalePicker beside the full-width Sign in button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/about");
  await page.waitForLoadState("networkidle");
  const open = page.locator(".public-path-header header").getByRole("button", { name: /open navigation menu/i });
  const drawer = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(async () => {
    await open.click();
    await expect(drawer).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });

  // Main tabs collapsed by default; no Check your booking button
  const servicesBtn = drawer.getByRole("button", { name: "Our services", exact: true });
  const destinationsLink = drawer.getByRole("link", { name: "Our Destinations", exact: true });
  const businessBtn = drawer.getByRole("button", { name: "For Business", exact: true });
  await expect(servicesBtn).toHaveAttribute("aria-expanded", "false");
  await expect(destinationsLink).toHaveAttribute("href", "/destinations");
  await expect(businessBtn).toHaveAttribute("aria-expanded", "false");
  await expect(drawer.getByRole("link", { name: "Airport transfers", exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: "Partners", exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: /Check your booking/i })).toHaveCount(0);

  // Single-row footer dock: LocalePicker left + flex-1 Sign in CTA right
  const signInLink = drawer.getByRole("link", { name: "Sign in", exact: true });
  await expect(signInLink).toHaveAttribute("href", "/account/sign-in");
  const footerMetrics = await drawer.evaluate((navEl) => {
    const row = navEl.querySelector('[data-mobile-menu-footer-row="true"]')!;
    const localeBtn = row.querySelector("button")!;
    const signIn = row.querySelector('[data-mobile-menu-signin="gradient"]')!;
    const rowBox = row.getBoundingClientRect();
    const localeBox = localeBtn.getBoundingClientRect();
    const signInBox = signIn.getBoundingClientRect();
    return {
      sameRow: Math.abs((localeBox.top + localeBox.height / 2) - (signInBox.top + signInBox.height / 2)) < 8,
      signInToRight: signInBox.left > localeBox.right,
      fillsRestOfRow: Math.abs(signInBox.right - rowBox.right) <= 2,
      backgroundImage: getComputedStyle(signIn).backgroundImage,
    };
  });
  expect(footerMetrics.sameRow, "LocalePicker and Sign in share one row").toBe(true);
  expect(footerMetrics.signInToRight, "Sign in sits to the right of LocalePicker").toBe(true);
  expect(footerMetrics.fillsRestOfRow, "Sign in covers the rest of the row width").toBe(true);
  expect(footerMetrics.backgroundImage, "Sign in uses a gradient background").toContain("linear-gradient");

  // Expand Our services -> 4 subtabs in exact order
  await servicesBtn.click();
  await expect(servicesBtn).toHaveAttribute("aria-expanded", "true");
  const serviceLinks = drawer.locator("#mobile-nav-our-services a");
  await expect(serviceLinks).toHaveText(["Airport transfers", "City-to-City transfers", "Hourly rates", "Day trips"]);
  await expect(serviceLinks.nth(0)).toHaveAttribute("href", "/airport-transfer");
  await expect(serviceLinks.nth(1)).toHaveAttribute("href", "/a-to-b-transfer");
  await expect(serviceLinks.nth(2)).toHaveAttribute("href", "/hourly-driver");
  await expect(serviceLinks.nth(3)).toHaveAttribute("href", "/trips");

  // Expand For Business -> collapses Our services and shows 3 subtabs in exact order
  await businessBtn.click();
  await expect(businessBtn).toHaveAttribute("aria-expanded", "true");
  await expect(servicesBtn).toHaveAttribute("aria-expanded", "false");
  const businessLinks = drawer.locator("#mobile-nav-for-business a");
  await expect(businessLinks).toHaveText(["Partners", "Travel agents", "Become a driver"]);
  await expect(businessLinks.nth(0)).toHaveAttribute("href", "/partners");
  await expect(businessLinks.nth(1)).toHaveAttribute("href", "/agencies");
  await expect(businessLinks.nth(2)).toHaveAttribute("href", "/drivers");

  // Closing and reopening resets expanded section state
  await drawer.getByRole("button", { name: /close navigation menu/i }).click();
  await expect(drawer).toBeHidden();
  await open.click();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Our services", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(drawer.getByRole("button", { name: "For Business", exact: true })).toHaveAttribute("aria-expanded", "false");
});

test("the language button is in the full menu and the Menu button opens the side menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/about");
  await expect(page.locator(".public-path-header header").getByRole("button", { name: /language|currency/i })).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  const menu = page.locator(".public-path-header header").getByRole("button", { name: /open navigation menu/i });
  await expect(async () => {
    await menu.click();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});
