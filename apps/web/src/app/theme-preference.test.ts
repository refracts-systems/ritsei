import { assert, describe, it } from "@effect/vitest"

import { storedDarkTheme, THEME_STORAGE_KEY } from "./theme-preference.ts"

const storage = (entries: Record<string, string>) => ({
  getItem: (key: string) => entries[key] ?? null,
})

describe("stored theme preference", () => {
  it("keeps a theme chosen before the rename until a new one is stored", () => {
    assert.strictEqual(storedDarkTheme(storage({ "ritsei.theme": "dark" })), true)
    assert.strictEqual(
      storedDarkTheme(storage({ "ritsei.theme": "dark", [THEME_STORAGE_KEY]: "light" })),
      false,
    )
  })

  it("leaves the choice to the operating system when nothing usable is stored", () => {
    assert.isUndefined(storedDarkTheme(storage({})))
    assert.isUndefined(storedDarkTheme(storage({ [THEME_STORAGE_KEY]: "sepia" })))
  })
})
