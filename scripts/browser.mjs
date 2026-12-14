// Test helper: drives the Chrome installed on this Mac in headless mode with a throwaway profile.
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BASE = process.env.BASE_URL || "http://localhost:3000";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export async function launch({ width = 1440, height = 900 } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "iww-chrome-"));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir, args: ["--no-first-run"] });
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  const logs = [];
  page.on("console", (m) => { if (["error", "warn"].includes(m.type())) logs.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  return { browser, page, logs, close: async () => { await browser.close(); fs.rmSync(userDataDir, { recursive: true, force: true }); } };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function clickText(page, text, selector = "button, a, label") {
  const ok = await page.evaluate((text, selector) => {
    const el = [...document.querySelectorAll(selector)].find((e) => e.textContent.trim().includes(text));
    if (!el) return false;
    el.click();
    return true;
  }, text, selector);
  if (!ok) throw new Error(`No ${selector} with text "${text}"`);
}
