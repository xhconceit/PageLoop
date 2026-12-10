import { expect, type Locator } from "@playwright/test";

export async function expectIndicatorAligned(indicator: Locator, item: Locator) {
  await expect
    .poll(async () => {
      const [pill, target] = await Promise.all([indicator.boundingBox(), item.boundingBox()]);
      if (!pill || !target) {
        return Infinity;
      }
      return Math.max(
        Math.abs(pill.x - target.x),
        Math.abs(pill.y - target.y),
        Math.abs(pill.width - target.width),
        Math.abs(pill.height - target.height),
      );
    })
    .toBeLessThanOrEqual(1);
}
