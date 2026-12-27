// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { VOTE_ANY2ORCA_URL, VOTE_ANY2U1_URL } from "../src/lib/communityVote";
import { SCHEMES, convertAndWait, demoModel, file, openProject, removeSavePicker } from "./helpers";

async function routeOfficialHost(context: BrowserContext, page: Page, baseURL: string) {
  const origin = baseURL.replace(/\/$/, "");
  const votingRequests: string[] = [];

  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.includes("easypromosapp.com")) {
      votingRequests.push(url);
      await route.abort();
      return;
    }
    if (url.startsWith("https://any2orca.com")) {
      try {
        const localUrl = url.replace("https://any2orca.com", origin);
        const response = await page.request.fetch(localUrl);
        const headers = { ...response.headers() };
        delete headers["content-encoding"];
        await route.fulfill({
          status: response.status(),
          headers,
          body: await response.body(),
        });
      } catch {
        await route.abort().catch(() => {});
      }
      return;
    }
    await route.continue();
  });

  return votingRequests;
}

test.beforeEach(async ({ page }) => {
  await removeSavePicker(page);
});

test("community vote line shows on any2orca.com before Jan 3, hides while loaded/unconverted, returns after conversion, and stops on Jan 4", async ({
  context,
  page,
  baseURL,
}) => {
  const votingRequests = await routeOfficialHost(context, page, baseURL!);
  await page.clock.install({ time: new Date("2026-12-27T12:00:00Z") });

  await page.goto("https://any2orca.com/");
  const vote = page.getByTestId("community-vote");
  await expect(vote).toBeVisible();
  await expect(vote).toContainText("If any2orca or any2u1 has helped you, please consider voting in Snapmaker's Innovation Fund by January 3.");
  await expect(vote).toContainText("A ballot needs 10 projects");

  const any2orcaLink = vote.getByRole("link", { name: /Vote for any2orca/ });
  const any2u1Link = vote.getByRole("link", { name: "any2u1" });
  await expect(any2orcaLink).toHaveAttribute("href", VOTE_ANY2ORCA_URL);
  await expect(any2orcaLink).toHaveAttribute("target", "_blank");
  await expect(any2orcaLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(any2u1Link).toHaveAttribute("href", VOTE_ANY2U1_URL);
  await expect(any2u1Link).toHaveAttribute("target", "_blank");
  await expect(any2u1Link).toHaveAttribute("rel", "noopener noreferrer");

  // Loaded but not yet converted: hidden
  await openProject(page);
  await expect(page.getByTestId("community-vote")).toHaveCount(0);

  // After conversion: shown under ActionBar with complete wording
  await convertAndWait(page);
  await expect(vote).toBeVisible();
  await expect(vote).toContainText("If any2orca or any2u1 helped, please consider voting in Snapmaker's Innovation Fund by January 3.");
  await expect(vote.getByRole("link", { name: /Vote for any2orca/ })).toHaveAttribute("href", VOTE_ANY2ORCA_URL);
  await expect(vote.getByRole("link", { name: "any2u1" })).toHaveAttribute("href", VOTE_ANY2U1_URL);

  // Batch view: hidden while staged, shown after batch conversion completes
  await page.goto("https://any2orca.com/");
  await page.getByTestId("file-input").setInputFiles([
    file("one.3mf", demoModel),
    file("two.3mf", demoModel),
  ]);
  await expect(page.getByRole("button", { name: /Convert All/i })).toBeVisible();
  await expect(page.getByTestId("community-vote")).toHaveCount(0);
  await page.getByRole("button", { name: /Convert All/i }).click();
  await expect(page.getByTestId("download-batch-zip")).toBeVisible({ timeout: 30_000 });
  await expect(vote).toBeVisible();
  await expect(vote).toContainText("If any2orca or any2u1 helped, please consider voting in Snapmaker's Innovation Fund by January 3.");

  // Never shown on /faq
  await page.goto("https://any2orca.com/faq");
  await expect(page.getByTestId("community-vote")).toHaveCount(0);

  // No request went to the voting site
  expect(votingRequests).toEqual([]);

  // On January 4, 2027, the line is gone
  await page.clock.setFixedTime(new Date("2027-01-04T00:00:00Z"));
  await page.goto("https://any2orca.com/");
  await expect(page.getByTestId("community-vote")).toHaveCount(0);
});

test("community vote line is not shown on plain localhost", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-27T12:00:00Z") });
  await page.goto("/");
  await expect(page.getByTestId("community-vote")).toHaveCount(0);
});

test("any2u1 Browser Extension card appears first in Beyond the Web App with all four links and hides with data-hide=beyond", async ({
  page,
}) => {
  await page.goto("/");
  const cards = page.locator(".beyond-section .beyond-card");
  await expect(cards).toHaveCount(4);

  const firstCard = cards.first();
  await expect(firstCard).toHaveAttribute("data-testid", "beyond-any2u1-card");
  await expect(firstCard.locator(".card-title")).toHaveText("Browser Extension");
  await expect(firstCard.locator(".card-text")).toContainText(
    "Download a 3MF the way you always do, and any2u1 offers to convert it for the Snapmaker U1.",
  );

  const expectedLinks: Array<[string, string]> = [
    ["See how any2u1 works", "https://any2u1.kuzuriao.com/"],
    [
      "Chrome and Brave",
      "https://chromewebstore.google.com/detail/any2u1-3mf-to-snapmaker-u/bjjicgfpooegokebfimgbkabinlbhidk",
    ],
    [
      "Edge",
      "https://microsoftedge.microsoft.com/addons/detail/any2u1-3mf-to-snapmaker-/cfninckbfcdecfaogpaiifjhmpkghgfi",
    ],
    ["Firefox", "https://addons.mozilla.org/firefox/addon/any2u1/"],
  ];
  for (const [label, href] of expectedLinks) {
    const link = firstCard.getByRole("link", { name: new RegExp(label) });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }

  // data-hide="beyond" hides the section including the any2u1 card
  await page.route("**/", async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace("<html ", '<html data-hide="beyond" ');
    await route.fulfill({ response: res, body: html });
  });
  await page.goto("/");
  await expect(page.getByTestId("beyond-any2u1-card")).toHaveCount(0);
});

test("community vote line and any2u1 card pass axe and keep Choose button position at 1440px and 390px @appearance", async ({
  context,
  page,
  baseURL,
}) => {
  await routeOfficialHost(context, page, baseURL!);
  await page.clock.install({ time: new Date("2026-12-27T12:00:00Z") });

  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1440, 390] as const) {
      await page.setViewportSize({ width, height: 900 });

      // Measure Choose button top on localhost (no vote line)
      await page.goto("/");
      const chooseTopWithout = await page
        .getByRole("button", { name: /Choose 3MF File/i })
        .evaluate((el) => Math.round(el.getBoundingClientRect().top));

      // Compare with any2orca.com (vote line showing)
      await page.goto("https://any2orca.com/");
      await expect(page.getByTestId("community-vote")).toBeVisible();
      const chooseTopWith = await page
        .getByRole("button", { name: /Choose 3MF File/i })
        .evaluate((el) => Math.round(el.getBoundingClientRect().top));
      expect(chooseTopWith, `Choose button stays put at ${width}px (${scheme})`).toBe(chooseTopWithout);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `no horizontal overflow at ${width}px (${scheme})`).toBeLessThanOrEqual(0);

      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations, `axe clean at ${width}px (${scheme})`).toEqual([]);
    }
  }
});
