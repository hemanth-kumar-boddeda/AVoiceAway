import { test as base } from "@playwright/test";

export * from "@playwright/test";

/**
 * Every spec imports `test` from here. Tests open extra browser contexts (a caregiver beside the elder, a second device) with
 * browser.newContext(), which Playwright does not close by itself: those pages kept polling the server and animating the orb during
 * LATER tests, which slowed frames to a few per second and competed with the next test's database reset (finale Batch B flake
 * investigation). This closes every context a test opened when that test ends.
 */
export const test = base.extend<{ closeExtraContexts: void }>({
  closeExtraContexts: [
    async ({ browser }, use) => {
      const before = new Set(browser.contexts());
      await use();
      for (const c of browser.contexts()) if (!before.has(c)) await c.close().catch(() => undefined);
    },
    { auto: true },
  ],
});
