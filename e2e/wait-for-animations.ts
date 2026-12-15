import type { Page } from "@playwright/test";

/**
 * Let finite transitions reach their painted colors before measuring contrast. Scroll-driven
 * animations (the reading-progress bar) only finish when the page scrolls, so they are skipped.
 */
export async function waitForAnimations(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.timeline === document.timeline &&
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished),
    ),
  );
}
