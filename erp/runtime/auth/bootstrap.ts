import "../../../tooling/load-env.ts"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import postgres from "postgres"

import { omitUndefined } from "../../../framework/foundation/mod.ts"
import {
  AuthService,
  type Principal,
  TenantAlreadyExists,
} from "../../../framework/modules/auth/mod.ts"
import {
  AuthorizationService,
  CapabilityAlreadyGranted,
  TenantMembershipNotFound,
} from "../../../framework/modules/authorization/mod.ts"
import {
  UserAccountAlreadyExists,
  UserAccountService,
} from "../../../framework/modules/identity/mod.ts"
import { asPostgresClient, validatePostgresVersion } from "../../../framework/platform/mod.ts"
import { isMain } from "../../../tooling/entrypoint.ts"
import { bootstrapCapabilities, bootstrapTenant } from "../api/bootstrap.ts"
import { readRuntimeConfiguration } from "../config.ts"
import { serviceLayers } from "../layers.ts"

const NonBlank = Schema.String.check(Schema.isPattern(/\S/))

const BootstrapEnvironment = Schema.Struct({
  email: NonBlank,
  tenantSlug: NonBlank,
  timezone: Schema.optionalKey(NonBlank),
  organizationName: NonBlank,
  branchName: NonBlank,
  branchTimezone: Schema.optionalKey(NonBlank),
  localTaxRegistration: Schema.optionalKey(NonBlank),
  dedicatedJournalCode: Schema.optionalKey(NonBlank),
  warehouseName: NonBlank,
  baseCurrency: NonBlank,
  fiscalYearStartMonth: Schema.Int,
  postingEnabled: Schema.Boolean,
  externalIssuer: Schema.optionalKey(NonBlank),
  externalSubject: Schema.optionalKey(NonBlank),
})

type BootstrapEnvironment = Schema.Schema.Type<typeof BootstrapEnvironment>

const env = (name: string, fallback?: string) => process.env[name] ?? fallback

const readEnvironment = () =>
  Schema.decodeUnknownEffect(BootstrapEnvironment)(
    omitUndefined({
      email: env("TUMAATA_BOOTSTRAP_EMAIL", "admin@example.test"),
      tenantSlug: env("TUMAATA_BOOTSTRAP_TENANT_SLUG", "local"),
      timezone: env("TUMAATA_BOOTSTRAP_TIMEZONE", "UTC"),
      organizationName: env("TUMAATA_BOOTSTRAP_ORGANIZATION_NAME", "Local Organization"),
      branchName: env("TUMAATA_BOOTSTRAP_BRANCH_NAME", "Main Branch"),
      branchTimezone: env("TUMAATA_BOOTSTRAP_BRANCH_TIMEZONE", "UTC"),
      localTaxRegistration: env("TUMAATA_BOOTSTRAP_LOCAL_TAX_REGISTRATION"),
      dedicatedJournalCode: env("TUMAATA_BOOTSTRAP_DEDICATED_JOURNAL_CODE"),
      warehouseName: env("TUMAATA_BOOTSTRAP_WAREHOUSE_NAME", "Main Warehouse"),
      baseCurrency: env("TUMAATA_BOOTSTRAP_BASE_CURRENCY", "USD"),
      fiscalYearStartMonth: Number.parseInt(
        env("TUMAATA_BOOTSTRAP_FISCAL_YEAR_START_MONTH", "1")!,
        10,
      ),
      postingEnabled: env("TUMAATA_BOOTSTRAP_POSTING_ENABLED", "false") === "true",
      externalIssuer: env("TUMAATA_BOOTSTRAP_EXTERNAL_ISSUER"),
      externalSubject: env("TUMAATA_BOOTSTRAP_EXTERNAL_SUBJECT"),
    }),
  )

const findOrCreateUser = (input: BootstrapEnvironment) =>
  Effect.gen(function* () {
    const users = yield* UserAccountService
    const email = input.email.trim().toLowerCase()
    const existing = (yield* users.list()).find((user) => user.email === email)

    if (existing !== undefined) return existing

    return yield* users.create({ email }).pipe(
      Effect.catch((error) =>
        error instanceof UserAccountAlreadyExists
          ? Effect.map(users.list(), (accounts) =>
              accounts.find((account) => account.email === email),
            )
          : Effect.fail(error),
      ),
      Effect.flatMap((account) =>
        account === undefined
          ? Effect.fail(new Error("bootstrap account disappeared"))
          : Effect.succeed(account),
      ),
    )
  })

const bindExternalSubject = (input: BootstrapEnvironment, userAccountId: string) =>
  Effect.gen(function* () {
    if (input.externalSubject === undefined) return
    const configuration = yield* readRuntimeConfiguration()

    const issuer =
      input.externalIssuer ??
      (configuration.authentication?.profile === "oidc"
        ? configuration.authentication.issuerUrl
        : undefined)

    if (issuer === undefined) {
      return yield* Effect.fail(new Error("TUMAATA_BOOTSTRAP_EXTERNAL_ISSUER is required"))
    }

    const users = yield* UserAccountService
    yield* users.bindExternalSubject({ issuer, subject: input.externalSubject, userAccountId })
  })

const ensureMembershipAndCapabilities = (principal: Principal, tenantId: string) =>
  Effect.gen(function* () {
    const authorization = yield* AuthorizationService

    const member = yield* authorization
      .getMember({
        userAccountId: principal.userAccountId,
        tenantId,
      })
      .pipe(
        Effect.catch((error) =>
          error instanceof TenantMembershipNotFound
            ? Effect.succeed(undefined)
            : Effect.fail(error),
        ),
      )

    if (member === undefined) {
      yield* authorization.addMember({
        userAccountId: principal.userAccountId,
        tenantId,
      })
    } else if (member.status === "suspended") {
      yield* authorization.activateMember({ userAccountId: principal.userAccountId, tenantId })
    }

    const grants = yield* authorization.listDirectGrants({
      userAccountId: principal.userAccountId,
      tenantId,
    })

    for (const capability of bootstrapCapabilities) {
      if (grants.some((grant) => grant.capability === capability)) continue
      yield* authorization
        .grant({
          userAccountId: principal.userAccountId,
          tenantId,
          capability,
        })
        .pipe(
          Effect.catch((error) =>
            error instanceof CapabilityAlreadyGranted
              ? Effect.succeed(undefined)
              : Effect.fail(error),
          ),
        )
    }
  })

const provision = (input: BootstrapEnvironment) =>
  Effect.gen(function* () {
    const auth = yield* AuthService
    const user = yield* findOrCreateUser(input)
    yield* bindExternalSubject(input, user.id)

    const principal = {
      userAccountId: user.id,
      sessionId: `bootstrap:${input.tenantSlug}`,
    } satisfies Principal

    const existing = yield* auth.findTenantBySlug(input.tenantSlug)

    if (existing !== undefined) {
      yield* ensureMembershipAndCapabilities(principal, existing.id)
      console.log(`tumaata bootstrap already exists for tenant '${existing.slug}'.`)

      return
    }

    const result = yield* bootstrapTenant({
      principal,
      slug: input.tenantSlug,
      organizationName: input.organizationName,
      branchName: input.branchName,
      warehouseName: input.warehouseName,
      baseCurrency: input.baseCurrency,
      precision: 2,
      fiscalYearStartMonth: input.fiscalYearStartMonth,
      postingEnabled: input.postingEnabled,
      ...omitUndefined({
        timezone: input.timezone,
        branchTimezone: input.branchTimezone,
        localTaxRegistration: input.localTaxRegistration,
        dedicatedJournalCode: input.dedicatedJournalCode,
      }),
    }).pipe(
      Effect.catch((error) =>
        error instanceof TenantAlreadyExists ? Effect.succeed(undefined) : Effect.fail(error),
      ),
    )

    if (result === undefined) {
      const tenant = yield* auth.findTenantBySlug(input.tenantSlug)

      if (tenant !== undefined) yield* ensureMembershipAndCapabilities(principal, tenant.id)
      console.log(`tumaata bootstrap already exists for tenant '${input.tenantSlug}'.`)
    } else {
      console.log(`tumaata bootstrap provisioned tenant '${result.tenant.slug}' for ${user.email}.`)
    }
  })

const run = Effect.scoped(
  Effect.gen(function* () {
    const input = yield* readEnvironment()
    const configuration = yield* readRuntimeConfiguration()
    const url = process.env["DATABASE_URL"]

    if (url === undefined || url.trim() === "") {
      return yield* Effect.fail(new Error("DATABASE_URL is required"))
    }

    const client = postgres(url)
    yield* Effect.addFinalizer(() => Effect.promise(() => client.end()))
    yield* validatePostgresVersion(asPostgresClient(client))
    yield* Effect.provide(provision(input), serviceLayers(client, configuration))
  }),
)

if (isMain(import.meta.url)) {
  run.pipe(NodeRuntime.runMain)
}
