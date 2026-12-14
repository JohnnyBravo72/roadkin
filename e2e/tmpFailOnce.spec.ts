import { expect, test } from '@playwright/test'

// TEMPORARY: checks that CI uploads a flaky test's trace. Removed in the next commit.
test('fails on its first try only', async ({ page }, testInfo) => {
  await page.goto('/')
  expect(testInfo.retry).toBeGreaterThan(0)
})
