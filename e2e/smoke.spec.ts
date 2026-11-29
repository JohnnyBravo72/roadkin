import { expect, test } from '@playwright/test'

test('app loads and shows the RoadKin heading', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })

  await page.goto('/')

  await expect(page).toHaveTitle('RoadKin')
  await expect(page.getByRole('heading', { level: 1, name: 'RoadKin' })).toBeVisible()
  expect(errors).toEqual([])
})
