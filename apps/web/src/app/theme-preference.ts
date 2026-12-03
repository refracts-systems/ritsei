export const THEME_STORAGE_KEY = "tumaata.theme"

// ADR-0153: a browser that chose a theme before the rename still holds it under this key.
const FORMER_THEME_STORAGE_KEY = "ritsei.theme"

export const storedDarkTheme = (storage: Pick<Storage, "getItem">): boolean | undefined => {
  const stored = storage.getItem(THEME_STORAGE_KEY) ?? storage.getItem(FORMER_THEME_STORAGE_KEY)

  return stored === "dark" || stored === "light" ? stored === "dark" : undefined
}
