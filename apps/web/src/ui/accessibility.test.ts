import { AxeBuilder } from "@axe-core/playwright"
import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { readdir, stat } from "node:fs/promises"
import { builtApp, mockLocalAuth } from "../../../../tests/frontend/browser.ts"

it.effect(
  "keeps the shell keyboard-accessible, labeled, responsive, and free of automated axe violations",
  () =>
    Effect.gen(function* () {
      const { page, url, errors } = yield* builtApp
      yield* Effect.promise(async () => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.goto(url)

        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
        assert.deepEqual(results.violations, [])
        await page.emulateMedia({
          reducedMotion: "reduce",
          forcedColors: "active",
        })
        assert.isTrue(
          await page.getByRole("button", { name: "Sign in locally", exact: true }).isVisible(),
        )
        assert.equal(await page.getByLabel("Tenant ID", { exact: true }).count(), 0)
        assert.equal(await page.getByLabel("Session token", { exact: true }).count(), 0)
        await mockLocalAuth(page)
        await page.getByRole("button", { name: "Sign in locally", exact: true }).click()
        await page.getByRole("heading", { name: "My work", exact: true }).waitFor()
        assert.isTrue(
          await page.getByRole("button", { name: "Dark theme", exact: true }).isVisible(),
        )
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= globalThis.innerWidth),
          true,
        )

        await page.getByRole("link", { name: "Skip to content", exact: true }).focus()
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("href")),
          "#main",
        )
        await page.keyboard.press("Tab")
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
          "tumaata home",
        )
        await page.getByRole("button", { name: "Dark theme", exact: true }).focus()
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Dark theme")
        assert.deepEqual(errors, [])
      })
    }),
  { timeout: 120_000 },
)

const collectFiles = async (
  directory: string,
): Promise<readonly { readonly path: string; readonly size: number }[]> => {
  const files: { path: string; size: number }[] = []

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path)))
    } else if (entry.isFile()) {
      files.push({ path, size: (await stat(path)).size })
    }
  }

  return files
}

it.effect(
  "keeps the built workflow semantic, split, bounded, and stable under repeated use",
  () =>
    Effect.gen(function* () {
      const { page, url, errors, outDir } = yield* builtApp
      yield* Effect.promise(async () => {
        await page.goto(url)
        assert.equal(await page.locator("html").getAttribute("lang"), "en")
        assert.isTrue(await page.getByRole("main").isVisible())
        assert.equal(
          await page.getByRole("heading", { name: "Sign in to tumaata", exact: true }).count(),
          1,
        )
        await mockLocalAuth(page)
        await page.getByRole("button", { name: "Sign in locally", exact: true }).click()
        await page.getByRole("heading", { name: "My work", exact: true }).waitFor()

        // Timed inside the page, from the click to the frame that follows it, so the budget measures
        // the interface and not the round trips of the test driver.
        const theme = await page
          .getByRole("button", { name: "Dark theme", exact: true })
          .evaluate(async (button: HTMLElement) => {
            const before = document.documentElement.dataset["theme"]
            const start = performance.now()
            button.click()
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
            const elapsed = performance.now() - start

            return { elapsed, before, after: document.documentElement.dataset["theme"] }
          })

        assert.notEqual(theme.after, theme.before, "the theme control must change the theme")
        assert.isTrue(theme.elapsed < 200, `theme interaction took ${theme.elapsed}ms`)

        await page.setViewportSize({ width: 390, height: 844 })
        await page.evaluate(() => {
          document.documentElement.style.zoom = "2"
        })
        assert.isTrue(await page.getByRole("heading", { name: "My work", exact: true }).isVisible())
        assert.isTrue(
          await page.getByRole("button", { name: "Dark theme", exact: true }).isVisible(),
        )
        await page.evaluate(() => {
          document.documentElement.style.zoom = ""
        })

        for (let index = 0; index < 12; index++) {
          await page.getByRole("button", { name: "Dark theme", exact: true }).click()
          await page.getByRole("button", { name: "Dark theme", exact: true }).click()
        }

        assert.equal(await page.getByRole("main").count(), 1)
        assert.deepEqual(errors, [])

        const files = await collectFiles(outDir)
        const javascript = files.filter(({ path }) => path.endsWith(".js"))
        const stylesheets = files.filter(({ path }) => path.endsWith(".css"))
        assert.isTrue(javascript.length >= 2, "route code should remain split")
        assert.isTrue(
          javascript.every(({ size }) => size <= 200_000),
          "every JavaScript chunk must stay below 200 KiB",
        )
        assert.isTrue(stylesheets.every(({ size }) => size <= 50_000))
      })
    }),
  { timeout: 120_000 },
)

it.effect(
  "keeps the signed-in shell free of automated axe violations in the dark theme",
  () =>
    Effect.gen(function* () {
      const { page, url, errors } = yield* builtApp
      yield* Effect.promise(async () => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.goto(url)
        await mockLocalAuth(page)
        await page.getByRole("button", { name: "Sign in locally", exact: true }).click()
        await page.getByRole("heading", { name: "My work", exact: true }).waitFor()

        await page.getByRole("button", { name: "Dark theme", exact: true }).click()
        await page.locator('[data-theme="dark"]').first().waitFor()

        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
        assert.deepEqual(results.violations, [])

        // A focused field takes a solid edge in the focus ring color: the halo alone is under 3:1.
        await page.keyboard.press("Control+k")
        const field = page.getByLabel("Filter workspaces")
        await field.waitFor()
        await page.waitForFunction(() => {
          const focused = document.activeElement

          return (
            focused !== null && getComputedStyle(focused).borderTopColor === "rgb(246, 167, 143)"
          )
        })
        assert.deepEqual(errors, [])
      })
    }),
  { timeout: 120_000 },
)
