/**
 * Captures the console screenshots used by the documentation: Russian into
 * docs/media/, English into docs/media/en/.
 *
 * A screenshot that has gone stale looks authoritative and is silently wrong,
 * so the pictures are produced by this script rather than by hand. It drives
 * the console's built-in bench source, which needs no backend: start the
 * console (`pnpm --dir web dev`, or the Compose stack) and run
 *
 *   node tools/docmedia/capture.mjs --base http://127.0.0.1:3000
 *
 * An installed Chrome or Edge is used instead of a downloaded browser.
 */

import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

/** The cards, in deck order; each becomes docs/media/<id>.png. */
const CARDS = ["overview", "monitor", "gateway", "emulator", "analyzer", "reference"];

const VIEWPORT = { width: 1440, height: 900 };
const SCALE = 2;
/** The charts are windows over recent polls; a cold console is a page of dashes. */
const WARMUP_MS = 25_000;
/** Long enough for the card slide-in animation to finish. */
const SETTLE_MS = 700;
const PREFERENCES_KEY = "ft12.console.preferences";

const args = parseArgs(process.argv.slice(2));
const BASE = args.base ?? "http://127.0.0.1:3000";
const OUT = args.out ?? "docs/media";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) out[argv[i].replace(/^--/, "")] = argv[i + 1];
  return out;
}

function findBrowser() {
  const found = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("no Chrome or Edge found; install one or edit CHROME_CANDIDATES");
  return found;
}

async function openCard(page, index) {
  await page.keyboard.press(String(index + 1));
  await page.waitForTimeout(SETTLE_MS);
}

/** Every card in the current language and theme, then the overview in Paper. */
async function shootAll(page, dir) {
  mkdirSync(dir, { recursive: true });
  for (const [index, card] of CARDS.entries()) {
    await openCard(page, index);
    if (card === "monitor") await page.getByRole("log").getByRole("button").last().click();
    await page.screenshot({ path: path.join(dir, `${card}.png`) });
    console.log(`captured ${path.join(dir, `${card}.png`)}`);
  }
  await openCard(page, 0);
  const theme = page.locator("header button[aria-label]").last();
  await theme.click();
  await page.waitForTimeout(SETTLE_MS);
  await page.screenshot({ path: path.join(dir, "overview-paper.png") });
  console.log(`captured ${path.join(dir, "overview-paper.png")}`);
  await theme.click();
  await page.waitForTimeout(SETTLE_MS);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: findBrowser() });
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
  await context.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [PREFERENCES_KEY, JSON.stringify({ theme: "midnight", locale: "en", source: "bench", card: "gateway" })],
  );
  const page = await context.newPage();
  await page.goto(`${BASE}/#gateway`);

  // Poll every second on a plain interval so the warm-up fills the charts.
  await page.getByRole("radio", { name: "Interval", exact: true }).click();
  await page.getByLabel("Interval", { exact: true }).selectOption("1000");
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForTimeout(WARMUP_MS);

  // English first (the labels above are English), then the same set in Russian.
  await shootAll(page, path.join(OUT, "en"));
  await page.getByRole("radio", { name: "RU" }).click();
  await shootAll(page, OUT);

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
