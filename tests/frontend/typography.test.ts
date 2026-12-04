import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import type { Page } from "playwright"
import { builtApp, connectToTenant, openedDialog } from "./browser.ts"

const tenantId = "01910000-0000-7000-8000-000000000010"

const customer = {
  id: "01910000-0000-7000-8000-000000000011",
  tenantId,
  name: "Northwind Customer",
  email: "northwind@example.test",
}

// The elements that name or label something, and the face and weight the browser gives each.
const rendered = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const style = getComputedStyle(element)

      return {
        text: element.textContent?.trim() ?? "",
        face: style.fontFamily.split(",")[0]?.replaceAll('"', "") ?? "",
        weight: style.fontWeight,
        case: style.textTransform,
      }
    }),
  )

const labels = "label, legend, thead th, nav a, nav p, [role=tab], button, h2, h3"

const inMono = async (page: Page) =>
  (await rendered(page, labels))
    .filter((element) => element.face === "IBM Plex Mono")
    .map((element) => element.text)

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

// The text sizes and the row height of ADR-0157.
it.effect(
  "sets table and button text at 15px, tabs at 16px, and rows at 56px",
  () =>
    Effect.gen(function* () {
      const { page, url, errors } = yield* builtApp
      yield* Effect.promise(async () => {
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
        const size = (element: Element) => getComputedStyle(element).fontSize
        const height = (element: Element) => element.getBoundingClientRect().height

        assert.equal(await row.locator("td").first().evaluate(size), "15px")
        assert.equal(await approve.evaluate(size), "15px")
        assert.equal(await approve.evaluate(height), 44)

        // The last row has no line under it, so a lone row measures the cell height exactly.
        assert.equal(await row.evaluate(height), 56)
        await row.evaluate((element) => {
          for (const button of element.querySelectorAll("button")) button.remove()
        })
        assert.equal(await row.evaluate(height), 56)

        await page.getByRole("link", { name: "Process Studio", exact: true }).click()
        const tab = page.getByRole("tab", { name: "Design", exact: true })
        await tab.waitFor()
        assert.deepEqual(
          await tab.evaluate((element) => {
            const style = getComputedStyle(element)

            return [style.fontSize, style.lineHeight, element.getBoundingClientRect().height]
          }),
          ["16px", "20px", 44],
        )
        assert.deepEqual(errors, [])
      })
    }),
  { timeout: 120_000 },
)

// ADR-0143: Mono is for numbers and codes, the serif for the screen title, and Plex Sans has no 500.
it.effect(
  "sets each kind of text in the face its role names",
  () =>
    Effect.gen(function* () {
      const { page, url, errors } = yield* builtApp
      yield* Effect.promise(async () => {
        await page.route("**/api/**", (route) => {
          const path = new URL(route.request().url()).pathname.replace(/^\/api/, "")

          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(path === "/sales/customers" ? [customer] : []),
          })
        })
        await connectToTenant(page, url, "session-token", tenantId, "User accounts")
        await page.getByRole("link", { name: "Revenue", exact: true }).click()
        await page.getByRole("link", { name: "Northwind Customer", exact: true }).waitFor()
        await page.getByRole("button", { name: "Create sales order", exact: true }).click()
        await openedDialog(page, "Create sales order")

        assert.deepEqual(await inMono(page), [])

        const all = await rendered(page, `${labels}, h1, a, p, td, th, span`)

        assert.deepEqual(
          all.filter((element) => element.face === "IBM Plex Sans" && element.weight === "500"),
          [],
        )

        const serif = await rendered(page, "h2, h3, legend, button, label, td, th")

        assert.deepEqual(
          serif.filter((element) => element.face === "Shippori Mincho"),
          [],
        )

        for (const element of await rendered(page, "thead th, dialog label[for]")) {
          assert.equal(element.case, "uppercase", element.text)
        }

        // The check must see a label set in Mono, or the empty list above proves nothing.
        await page.evaluate(() => {
          const fixture = document.createElement("label")
          fixture.className = "font-mono"
          fixture.textContent = "Mono label fixture"
          document.body.append(fixture)
        })
        assert.deepEqual(await inMono(page), ["Mono label fixture"])
        assert.deepEqual(errors, [])
      })
    }),
  { timeout: 120_000 },
)
