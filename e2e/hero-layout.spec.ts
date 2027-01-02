import { expect, test } from "@playwright/test";
import { closeDevNotice } from "./dev-notice";

// The homepage hero is a full-viewport-minus-141px (calc(100svh - 141px)) desktop editorial stage aligned with the 1160px header column:
// a full-bleed HD hero photo with scrim, vertically centered heading & search form cleanly below the
// overlay header, the white service-tab pill with a sliding Waydidi-orange indicator, a one-row search
// bar from 1024px, and a stacked search card below that.
test.skip(({ isMobile }) => isMobile, "Sizes are set below; the phone project only repeats the desktop browser");

const layout = (page: import("@playwright/test").Page) => page.evaluate(() => {
  const rect = (element: Element) => { const b = element.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height }; };
  const h1 = document.querySelector("h1")!;
  const form = document.querySelector("#booking-search")!;
  const bar = form.children[1] as HTMLElement;
  const sub = h1.nextElementSibling as HTMLElement | null;
  const header = document.querySelector("header")!;
  return {
    h1: rect(h1), fontSize: parseFloat(getComputedStyle(h1).fontSize),
    sub: { shown: Boolean(sub && sub.getBoundingClientRect().height > 0) },
    tabs: rect(form.children[0]),
    bar: { ...rect(bar), radius: parseFloat(getComputedStyle(bar).borderRadius) },
    hero: rect(h1.closest("section")!),
    header: rect(header),
    logo: rect(document.querySelector("header [role=img]")!),
    column: document.documentElement.clientWidth,
  };
});

for (const [width, height] of [[1440, 900], [1280, 800], [1024, 768]]) {
  test(`hero at ${width}px: full-viewport stage, heading, one-row search bar, ${width >= 1280 ? "aligned with the header logo" : "20px side spacing"}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const g = await layout(page);
    expect(g.fontSize).toBeCloseTo(37.33, 0);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Private transfers with English-speaking drivers in Thailand",
      }),
    ).toBeVisible();
    const h1Lines = await page.evaluate(() => {
      const h1 = document.querySelector("h1")!;
      const range = document.createRange();
      const lines: { top: number; text: string }[] = [];
      for (const node of h1.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const text = (node.textContent ?? "").trim();
        if (!text) continue;
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        for (const r of rects) {
          lines.push({ top: Math.round(r.top), text });
        }
      }
      return lines;
    });
    expect(h1Lines.map((l) => l.text)).toEqual([
      "Private transfers with English-speaking drivers",
      "in Thailand",
    ]);
    expect(h1Lines[1].top).toBeGreaterThan(h1Lines[0].top + 20);
    expect(g.hero.h, "hero height is 141px shorter than viewport").toBeGreaterThanOrEqual(height - 143);
    expect(g.hero.h, "hero bottom sits 141px above viewport bottom").toBeLessThanOrEqual(height - 139);
    expect(g.h1.y, "heading clears overlay header").toBeGreaterThanOrEqual(g.header.h + 24);
    expect(g.h1.y, "heading sits within upper-middle viewport").toBeLessThan(height * 0.65);
    expect(g.sub.shown).toBe(false);
    expect(g.tabs.y).toBeGreaterThan(g.h1.y + g.h1.h);
    expect(g.bar.y).toBeGreaterThan(g.tabs.y + g.tabs.h);
    expect(g.bar.y + g.bar.h, "search bar stays above the fold").toBeLessThanOrEqual(height);
    expect(g.bar.h, "one row, not stacked").toBeLessThan(90);
    expect(g.bar.radius, "rounded search bar").toBeGreaterThanOrEqual(16);
    // The heading starts exactly where the header logo does: the same 1160px column.
    expect(Math.round(g.h1.x)).toBe(Math.round(g.logo.x));
    expect(Math.round(g.h1.x)).toBe(Math.max(20, Math.round((g.column - 1160) / 2)));
  });
}

test("hero at 768px: full-viewport stage with stacked rounded card under the tabs", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const g = await layout(page);
  expect(g.fontSize).toBeCloseTo(37.33, 0);
  expect(g.hero.h, "hero height is 141px shorter than viewport").toBeGreaterThanOrEqual(1024 - 143);
  expect(g.hero.h, "hero bottom sits 141px above viewport bottom").toBeLessThanOrEqual(1024 - 139);
  expect(g.h1.y, "heading clears overlay header").toBeGreaterThanOrEqual(g.header.h + 24);
  expect(g.bar.y + g.bar.h, "search card stays above the fold").toBeLessThanOrEqual(1024);
  expect(g.sub.shown).toBe(false);
  expect(g.bar.radius).toBeGreaterThanOrEqual(16);
  expect(g.bar.h, "stacked fields").toBeGreaterThan(220);
  expect(g.bar.h).toBeLessThan(460);
  expect(Math.round(g.h1.x)).toBe(20);
});

test("hero at 390px: mobile compact stage (-95px), heading, no subtitle, stacked card under the tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const g = await layout(page);
  expect(g.fontSize).toBeCloseTo(25.33, 0);
  const mobileH1 = await page.evaluate(() => {
    const h1 = document.querySelector("h1")!;
    const br = h1.querySelector("br");
    const brDisplay = br ? getComputedStyle(br).display : "none";
    const textNodes = [...h1.childNodes].filter(
      (n): n is Text => n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim()),
    );
    const range = document.createRange();
    const firstNode = textNodes[0];
    const lastNode = textNodes[textNodes.length - 1];
    const driversIdx = firstNode?.textContent?.lastIndexOf("drivers") ?? -1;
    let driversTop = -1;
    if (firstNode && driversIdx >= 0) {
      range.setStart(firstNode, driversIdx);
      range.setEnd(firstNode, driversIdx + "drivers".length);
      driversTop = Math.round(range.getBoundingClientRect().top);
    }
    let thailandTop = -1;
    if (lastNode) {
      range.selectNodeContents(lastNode);
      thailandTop = Math.round(range.getBoundingClientRect().top);
    }
    return {
      height: Math.round(h1.getBoundingClientRect().height),
      brDisplay,
      driversTop,
      thailandTop,
    };
  });
  expect(mobileH1.brDisplay).toBe("none");
  expect(mobileH1.height, "mobile H1 wraps cleanly in 2 lines, not 3").toBeLessThan(75);
  expect(
    Math.abs(mobileH1.thailandTop - mobileH1.driversTop),
    '"in Thailand" shares the same vertical line as "drivers"',
  ).toBeLessThanOrEqual(4);
  expect(g.hero.h, "mobile hero height is 95px shorter than viewport").toBeGreaterThanOrEqual(844 - 97);
  expect(g.hero.h, "mobile hero bottom sits 95px above viewport bottom").toBeLessThanOrEqual(844 - 93);
  expect(g.h1.y, "heading clears overlay header").toBeGreaterThanOrEqual(g.header.h + 24);
  expect(g.bar.y + g.bar.h, "search card stays above the fold").toBeLessThanOrEqual(844);
  expect(g.sub.shown).toBe(false);
  expect(g.bar.radius).toBeGreaterThanOrEqual(16);
  expect(g.bar.h).toBeGreaterThan(220);
  expect(g.bar.h).toBeLessThan(460);
  expect(Math.round(g.h1.x)).toBe(20);
});

// The chosen departure date and time sit on two lines in the one-row bar. Even the widest weekday, month and time
// ("Wed, Sep 30", "12:30 pm") must show in full on every desktop width, without making the bar taller.
for (const width of [1440, 1280, 1100, 1024]) {
  test(`the chosen departure date and time are never cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /Departure/ }).click();
    await page.getByRole("button", { name: "Done" }).click();
    const result = await page.evaluate(() => {
      const form = document.querySelector("#booking-search")!;
      const button = [...form.querySelectorAll("button[aria-expanded]")].find((b) => /\d{1,2}:\d{2}/.test(b.textContent ?? "") && b.getBoundingClientRect().width > 0)!;
      const lines = [...button.querySelectorAll("span")].filter((el) => el.children.length === 0 && (el.textContent ?? "").trim() && el.getBoundingClientRect().width > 0);
      lines[0].textContent = "Wed, Sep 30";
      lines[1].textContent = "12:30 pm";
      return { count: lines.length, cut: lines.map((el) => el.scrollWidth > el.clientWidth + 1), bar: form.children[1].getBoundingClientRect().height };
    });
    expect(result.count, "date and time on two lines").toBe(2);
    expect(result.cut, "nothing is cut off").toEqual([false, false]);
    expect(result.bar, "the bar stays one row").toBeLessThan(90);
  });
}

test("the service tabs are a white pill with a sliding Waydidi-orange indicator, white active text, and swap the hero photo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);
  const tab = (name: string) => page.locator("#booking-search").getByRole("tab", { name });
  const tablist = page.locator("#booking-search").getByRole("tablist");
  const submit = page.locator('#booking-search button[type="submit"]');
  const transferLayer = page.locator('section picture[data-hero-layer="transfer"]');
  const hourlyLayer = page.locator('section picture[data-hero-layer="hourly"]');

  expect(await tablist.evaluate(el => getComputedStyle(el).backgroundColor), "the white pill behind both tabs").toBe("rgb(255, 255, 255)");
  expect(await tablist.locator(".t-tabs-pill").evaluate(el => getComputedStyle(el).backgroundColor), "orange sliding pill").toBe("rgb(255, 138, 5)");
  await expect(tab("Transfer")).toHaveAttribute("aria-selected", "true");
  await expect(tab("By the hour")).toHaveAttribute("aria-selected", "false");
  await expect(tab("Transfer")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(submit).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(transferLayer).toHaveAttribute("data-active", "true");
  await expect(transferLayer.locator('img[src="/hero-home.webp"]')).toBeVisible();
  await expect(hourlyLayer).toHaveAttribute("data-active", "false");

  await tab("By the hour").click();
  await expect(tab("By the hour")).toHaveAttribute("aria-selected", "true");
  await expect(tab("Transfer")).toHaveAttribute("aria-selected", "false");
  await expect(tab("By the hour")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(submit).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(hourlyLayer).toHaveAttribute("data-active", "true");
  await expect(hourlyLayer.locator('img[src="/hero-hourly.webp"]')).toBeVisible();
  await expect(transferLayer).toHaveAttribute("data-active", "false");

  await tab("Transfer").click();
  await expect(tab("Transfer")).toHaveAttribute("aria-selected", "true");
  await expect(transferLayer).toHaveAttribute("data-active", "true");
  await expect(hourlyLayer).toHaveAttribute("data-active", "false");
});

for (const [label, width, height] of [
  ["phone", 390, 844],
  ["desktop", 1440, 900],
] as const) {
  test(`Transfer and By the hour keep identical hero height and swap background picture on ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await closeDevNotice(page);

    const measure = () =>
      page.evaluate(() => {
        const hero = document.querySelector("h1")!.closest("section")!;
        const activeLayer = hero.querySelector('picture[data-hero-layer][data-active="true"]')!;
        const img = activeLayer.querySelector("img")!;
        const bar = document.querySelector("#booking-search")!.children[1] as HTMLElement;
        return {
          heroHeight: Math.round(hero.getBoundingClientRect().height),
          imgHeight: Math.round(img.getBoundingClientRect().height),
          barHeight: Math.round(bar.getBoundingClientRect().height),
          layer: activeLayer.getAttribute("data-hero-layer"),
          src: img.getAttribute("src"),
        };
      });

    const expectedBottomOffset = label === "phone" ? 95 : 141;
    const transfer = await measure();
    expect(transfer.layer).toBe("transfer");
    expect(transfer.src).toBe("/hero-home.webp");
    expect(transfer.heroHeight, `Transfer hero height is ${expectedBottomOffset}px shorter than viewport`).toBeGreaterThanOrEqual(height - expectedBottomOffset - 2);
    expect(transfer.heroHeight, `Transfer hero bottom sits ${expectedBottomOffset}px above viewport bottom`).toBeLessThanOrEqual(height - expectedBottomOffset + 2);

    await page.locator("#booking-search").getByRole("tab", { name: "By the hour" }).click();
    await expect(page.locator("#booking-search").getByRole("tab", { name: "By the hour" })).toHaveAttribute("aria-selected", "true");
    const hourly = await measure();

    expect(hourly.layer).toBe("hourly");
    expect(hourly.src).toBe("/hero-hourly.webp");
    expect(hourly.barHeight, "same search card height").toBe(transfer.barHeight);
    expect(hourly.heroHeight, "same hero section height").toBe(transfer.heroHeight);
    expect(hourly.imgHeight, "same background image height").toBe(transfer.imgHeight);

    await page.locator("#booking-search").getByRole("tab", { name: "Transfer" }).click();
    await expect(page.locator("#booking-search").getByRole("tab", { name: "Transfer" })).toHaveAttribute("aria-selected", "true");
    const back = await measure();
    expect(back.layer).toBe("transfer");
    expect(back.src).toBe("/hero-home.webp");
    expect(back.heroHeight, "same hero section height after returning").toBe(transfer.heroHeight);
  });
}

test("TripAdvisor top corners (+10px), How it works flat bottom media corners, and /help homepage Figtree typography", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const homeStyle = await page.evaluate(() => {
    const ta = document.querySelector('section[aria-label="Waydidi Travel TripAdvisor reviews"]')!;
    const taCs = getComputedStyle(ta);
    const howMedia = [...document.querySelectorAll('section[aria-labelledby="how-heading"] ol > li > div:first-child')].map((el) => {
      const cs = getComputedStyle(el);
      return { bl: cs.borderBottomLeftRadius, br: cs.borderBottomRightRadius };
    });
    return {
      tl: parseFloat(taCs.borderTopLeftRadius),
      tr: parseFloat(taCs.borderTopRightRadius),
      howMedia,
    };
  });
  expect(homeStyle.tl).toBeCloseTo(23.33, 1);
  expect(homeStyle.tr).toBeCloseTo(23.33, 1);
  expect(homeStyle.howMedia).toEqual([
    { bl: "0px", br: "0px" },
    { bl: "0px", br: "0px" },
    { bl: "0px", br: "0px" },
  ]);

  await page.goto("/help");
  await page.waitForLoadState("networkidle");
  const helpStyle = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    const h1 = main.querySelector("h1")!;
    return {
      mainFont: getComputedStyle(main).fontFamily,
      h1Font: getComputedStyle(h1).fontFamily,
      h1Weight: getComputedStyle(h1).fontWeight,
    };
  });
  expect(helpStyle.mainFont).toMatch(/Figtree/i);
  expect(helpStyle.h1Font).toMatch(/Figtree/i);
  expect(helpStyle.h1Weight).toBe("600");
});

test("trust bar shows shield-check cancellation on the left and Tripadvisor on the right on desktop, stacking cleanly on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const section = page.locator('section[aria-label="Waydidi Travel TripAdvisor reviews"]');
  const cancelItem = section.locator('[data-trust-cancel="true"]');
  const shieldSvg = cancelItem.locator("svg");
  const tripadvisorLink = section.getByRole("link", { name: /Tripadvisor/i });

  await expect(cancelItem).toBeVisible();
  await expect(cancelItem).toHaveText("Cancel for free 24 hours before departure");
  await expect(shieldSvg).toBeVisible();
  await expect(tripadvisorLink).toBeVisible();
  await expect(section).not.toContainText("Trustpilot");
  await expect(section).not.toContainText("5,314");

  const cancelBox = await cancelItem.boundingBox();
  const tripadvisorBox = await tripadvisorLink.boundingBox();
  expect(cancelBox).not.toBeNull();
  expect(tripadvisorBox).not.toBeNull();
  expect(cancelBox!.x + cancelBox!.width).toBeLessThan(tripadvisorBox!.x);
  const cancelCenterY = cancelBox!.y + cancelBox!.height / 2;
  const tripadvisorCenterY = tripadvisorBox!.y + tripadvisorBox!.height / 2;
  expect(Math.abs(cancelCenterY - tripadvisorCenterY)).toBeLessThanOrEqual(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  await expect(cancelItem).toBeVisible();
  await expect(shieldSvg).toBeVisible();
  await expect(tripadvisorLink).toBeVisible();

  const mobileCancelBox = await cancelItem.boundingBox();
  const mobileTripadvisorBox = await tripadvisorLink.boundingBox();
  expect(mobileCancelBox).not.toBeNull();
  expect(mobileTripadvisorBox).not.toBeNull();
  expect(mobileTripadvisorBox!.y).toBeGreaterThanOrEqual(mobileCancelBox!.y + mobileCancelBox!.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("Transfer hero uses upward object-position crop and clicking the header logo from Step 2 returns to the homepage hero", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await closeDevNotice(page);

  const objectPosition = await page.evaluate(() => {
    const img = document.querySelector('section picture[data-hero-layer="transfer"] img')!;
    return getComputedStyle(img).objectPosition;
  });
  expect(objectPosition).toBe("50% 12%");

  await page.getByRole("textbox", { name: "Pickup location" }).fill("Grande Centre Point Sukhumvit 55, Bangkok");
  await page.getByRole("textbox", { name: "Drop-off location" }).fill("Hilton Pattaya");
  await page.getByRole("button", { name: /Departure/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Select your ride" })).toBeVisible();
  await page.getByRole("button", { name: /Next: Passenger details|Request a quote/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Passenger details" })).toBeVisible();

  await page.locator("header").getByRole("link", { name: /Waydidi/i }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Private transfers with English-speaking drivers in Thailand" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});
