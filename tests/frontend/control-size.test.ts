import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { builtApp, connectToTenant } from "./browser.ts"

const tenantId = "01910000-0000-7000-8000-000000000010"

const request = {
  id: "01910000-0000-7000-8000-000000000012",
  tenantId,
  subjectType: "procurement.purchase_order",
  subjectId: "01910000-0000-7000-8000-000000000013",
  amount: "600.00",
  reason: "Over limit",
  status: "pending",
  requestedBy: "01910000-0000-7000-8000-000000000014",
  decidedBy: null,
  decidedAt: null,
}

// Floors, not values (ADR-0158): a control is at least 44px tall, and a row holding buttons is as
// tall as the same row without them. Text sizes and the row height itself are theme values.
it.effect(
  "keeps controls at least 44px tall and a row as tall with its buttons as without",
  () =>
    Effect.gen(function* () {
      const { page, url, errors } = yield* builtApp
      yield* Effect.promise(async () => {
        // Process Studio loads several lists; every list is empty except the approval queue.
        await page.route("**/api/**", (route) => {
          const path = new URL(route.request().url()).pathname.replace(/^\/api/, "")

          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(path === "/approvals/requests" ? [request] : []),
          })
        })
        await connectToTenant(page, url, "session-token", tenantId, "User accounts")
        await page.getByRole("link", { name: "Approvals", exact: true }).click()
        await page.getByRole("link", { name: "Purchase order", exact: true }).waitFor()

        const row = page.locator("tbody tr").first()
        const approve = row.getByRole("button", { name: /^Approve/ })
        const height = (element: Element) => element.getBoundingClientRect().height

        assert.isAtLeast(await approve.evaluate(height), 44)

        // The last row has no line under it, so a lone row measures the cell height exactly.
        const withButtons = await row.evaluate(height)
        await row.evaluate((element) => {
          for (const button of element.querySelectorAll("button")) button.remove()
        })
        assert.equal(await row.evaluate(height), withButtons)

        await page.getByRole("link", { name: "Process Studio", exact: true }).click()
        const tab = page.getByRole("tab", { name: "Design", exact: true })
        await tab.waitFor()
        assert.isAtLeast(await tab.evaluate(height), 44)
        assert.deepEqual(errors, [])
      })
    }),
  { timeout: 120_000 },
)
