import { cn } from "../internal/classes.ts"

// Approved semantic text styles. Components should not choose raw type tokens.
export const typography = {
  body: cn("type-body"),
  label: cn("type-label"),
  fieldLabel: cn("type-field-label"),
  helper: cn("type-helper"),
  metadata: cn("type-metadata"),
  tableHeader: cn("type-table-header"),
  tableCell: cn("type-table-cell"),
  pageTitle: cn("type-page-title"),
  sectionTitle: cn("type-section-title"),
  display: cn("type-display"),
  button: cn("type-button"),
  status: cn("type-status"),
  numeric: cn("type-numeric"),
  code: cn("type-code"),
} as const
