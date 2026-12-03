import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

import { journalBalances } from "./journal-balance.ts"

const NonEmptyString = Schema.String.check(Schema.isPattern(/\S/))
const PositiveInteger = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 0x7fffffff }))
const CurrencyCode = Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/))
const MinorAmount = Schema.String.check(Schema.isPattern(/^(0|[1-9]\d*)$/))

export const FinancialLedgerAuthority = Schema.Literals(["postgresql", "tigerbeetle"])

export type FinancialLedgerAuthority = Schema.Schema.Type<typeof FinancialLedgerAuthority>

export const FinancialAccountConstraint = Schema.Literals([
  "none",
  "debits_must_not_exceed_credits",
  "credits_must_not_exceed_debits",
])

export const CreateExecutionAccountInput = Schema.Struct({
  tenantId: NonEmptyString,
  legalEntityId: NonEmptyString,
  accountId: NonEmptyString,
  currency: CurrencyCode,
  mappingVersion: PositiveInteger,
  balanceConstraint: Schema.optionalKey(FinancialAccountConstraint),
})

export const FinancialJournalLine = Schema.Struct({
  accountId: NonEmptyString,
  debitMinor: MinorAmount,
  creditMinor: MinorAmount,
})

export const PostFinancialJournalInput = Schema.Struct({
  tenantId: NonEmptyString,
  legalEntityId: NonEmptyString,
  operationId: NonEmptyString,
  journalId: NonEmptyString,
  reference: NonEmptyString,
  currency: CurrencyCode,
  mappingVersion: PositiveInteger,
  lines: Schema.Array(FinancialJournalLine),
})

export const GetFinancialBalanceInput = Schema.Struct({
  tenantId: NonEmptyString,
  legalEntityId: NonEmptyString,
  accountId: NonEmptyString,
  currency: CurrencyCode,
  mappingVersion: PositiveInteger,
})

export const FinancialRejectionReason = Schema.Literals([
  "invalid_account",
  "invalid_amount",
  "unbalanced",
  "constraint_violation",
])

export const FinancialManualRecoveryReason = Schema.Literals([
  "mapping_mismatch",
  "conflicting_replay",
  "reconciliation_required",
  "engine_routing_changed",
])

export const ExecutionAccountAccepted = Schema.TaggedStruct("accepted", {
  accountId: NonEmptyString,
  mappingVersion: PositiveInteger,
  acceptedAt: NonEmptyString,
})

export const ExecutionAccountRejected = Schema.TaggedStruct("rejected", {
  accountId: NonEmptyString,
  reason: FinancialRejectionReason,
})

export const ExecutionAccountUnknown = Schema.TaggedStruct("unknown", {
  accountId: NonEmptyString,
  reason: Schema.Literals(["unavailable", "response_lost"]),
})

export const ExecutionAccountManualRecovery = Schema.TaggedStruct("manual_recovery", {
  accountId: NonEmptyString,
  reason: FinancialManualRecoveryReason,
})

export const ExecutionAccountOutcome = Schema.Union([
  ExecutionAccountAccepted,
  ExecutionAccountRejected,
  ExecutionAccountUnknown,
  ExecutionAccountManualRecovery,
]).pipe(Schema.toTaggedUnion("_tag"))

export const FinancialExecutionAccepted = Schema.TaggedStruct("accepted", {
  operationId: NonEmptyString,
  mappingVersion: PositiveInteger,
  acceptedAt: NonEmptyString,
  transferCount: PositiveInteger,
  transferIds: Schema.Array(NonEmptyString).check(Schema.isMinLength(1)),
})

export const FinancialExecutionRejected = Schema.TaggedStruct("rejected", {
  operationId: NonEmptyString,
  reason: FinancialRejectionReason,
})

export const FinancialExecutionUnknown = Schema.TaggedStruct("unknown", {
  operationId: NonEmptyString,
  reason: Schema.Literals(["unavailable", "response_lost", "not_found"]),
})

export const FinancialExecutionManualRecovery = Schema.TaggedStruct("manual_recovery", {
  operationId: NonEmptyString,
  reason: FinancialManualRecoveryReason,
})

export const FinancialExecutionOutcome = Schema.Union([
  FinancialExecutionAccepted,
  FinancialExecutionRejected,
  FinancialExecutionUnknown,
  FinancialExecutionManualRecovery,
]).pipe(Schema.toTaggedUnion("_tag"))

export const FinancialBalanceAvailable = Schema.TaggedStruct("available", {
  accountId: NonEmptyString,
  mappingVersion: PositiveInteger,
  debitsPendingMinor: MinorAmount,
  debitsPostedMinor: MinorAmount,
  creditsPendingMinor: MinorAmount,
  creditsPostedMinor: MinorAmount,
})

export const FinancialBalanceNotFound = Schema.TaggedStruct("not_found", {
  accountId: NonEmptyString,
})

export const FinancialBalanceUnknown = Schema.TaggedStruct("unknown", {
  accountId: NonEmptyString,
  reason: Schema.Literals(["unavailable", "response_lost"]),
})

export const FinancialBalanceManualRecovery = Schema.TaggedStruct("manual_recovery", {
  accountId: NonEmptyString,
  reason: FinancialManualRecoveryReason,
})

export const FinancialBalanceOutcome = Schema.Union([
  FinancialBalanceAvailable,
  FinancialBalanceNotFound,
  FinancialBalanceUnknown,
  FinancialBalanceManualRecovery,
]).pipe(Schema.toTaggedUnion("_tag"))

export type FinancialAccountConstraint = Schema.Schema.Type<typeof FinancialAccountConstraint>

export type CreateExecutionAccountInput = Schema.Schema.Type<typeof CreateExecutionAccountInput>

export type FinancialJournalLine = Schema.Schema.Type<typeof FinancialJournalLine>

export type PostFinancialJournalInput = Schema.Schema.Type<typeof PostFinancialJournalInput>

export type GetFinancialBalanceInput = Schema.Schema.Type<typeof GetFinancialBalanceInput>

export type ExecutionAccountOutcome = Schema.Schema.Type<typeof ExecutionAccountOutcome>

export type FinancialExecutionOutcome = Schema.Schema.Type<typeof FinancialExecutionOutcome>

export type FinancialBalanceOutcome = Schema.Schema.Type<typeof FinancialBalanceOutcome>

export interface FinancialLedgerPort {
  readonly authority: FinancialLedgerAuthority
  readonly createExecutionAccount: (
    input: Schema.Codec.Encoded<typeof CreateExecutionAccountInput>,
  ) => Effect.Effect<ExecutionAccountOutcome, Schema.SchemaError>
  readonly postJournal: (
    input: Schema.Codec.Encoded<typeof PostFinancialJournalInput>,
  ) => Effect.Effect<FinancialExecutionOutcome, Schema.SchemaError>
  readonly reconcileJournal: (
    input: Schema.Codec.Encoded<typeof PostFinancialJournalInput>,
  ) => Effect.Effect<FinancialExecutionOutcome, Schema.SchemaError>
  readonly expectedTransferIds: (
    input: Schema.Codec.Encoded<typeof PostFinancialJournalInput>,
  ) => Effect.Effect<readonly string[], Schema.SchemaError>
  readonly getBalance: (
    input: Schema.Codec.Encoded<typeof GetFinancialBalanceInput>,
  ) => Effect.Effect<FinancialBalanceOutcome, Schema.SchemaError>
}

export const FinancialLedgerPort = Context.Service<FinancialLedgerPort>(
  "tumaata/FinancialLedgerPort",
)

type TestAdapterOptions = Readonly<{
  readonly loseResponseFor?: string
  readonly failBeforeSubmissionFor?: string
  readonly unavailableFor?: string
  readonly unavailableOnceFor?: string
  readonly corruptTransferIdsFor?: string
}>

const U128_MAX = (1n << 128n) - 1n

const accountKey = (input: CreateExecutionAccountInput | GetFinancialBalanceInput) =>
  `${input.tenantId}:${input.legalEntityId}:${input.accountId}:${input.currency.toUpperCase()}:${input.mappingVersion}`

const operationKey = (input: PostFinancialJournalInput) =>
  `${input.tenantId}:${input.legalEntityId}:${input.operationId}`

const expectedTestTransferIds = (input: PostFinancialJournalInput) => {
  const debits = input.lines
    .filter((line) => BigInt(line.debitMinor) > 0n)
    .map((line) => BigInt(line.debitMinor))

  const credits = input.lines
    .filter((line) => BigInt(line.creditMinor) > 0n)
    .map((line) => BigInt(line.creditMinor))

  let debitIndex = 0
  let creditIndex = 0
  let transferCount = 0

  while (debitIndex < debits.length && creditIndex < credits.length) {
    const amount =
      debits[debitIndex]! < credits[creditIndex]! ? debits[debitIndex]! : credits[creditIndex]!

    debits[debitIndex] = debits[debitIndex]! - amount
    credits[creditIndex] = credits[creditIndex]! - amount

    if (debits[debitIndex] === 0n) debitIndex += 1

    if (credits[creditIndex] === 0n) creditIndex += 1
    transferCount += 1
  }

  return Array.from(
    { length: transferCount },
    (_, index) => `transfer:${operationKey(input)}:${index}`,
  )
}

const normalizeLines = (lines: readonly FinancialJournalLine[]) =>
  lines.map((line) => `${line.accountId}:${line.debitMinor}:${line.creditMinor}`)

const parseMinor = (value: string) => BigInt(value)

const sameAccountInput = (left: CreateExecutionAccountInput, right: CreateExecutionAccountInput) =>
  left.tenantId === right.tenantId &&
  left.legalEntityId === right.legalEntityId &&
  left.accountId === right.accountId &&
  left.currency.toUpperCase() === right.currency.toUpperCase() &&
  left.mappingVersion === right.mappingVersion &&
  (left.balanceConstraint ?? "none") === (right.balanceConstraint ?? "none")

const violatesConstraint = (
  account: CreateExecutionAccountInput,
  balance: { debitsPostedMinor: bigint; creditsPostedMinor: bigint },
) => {
  switch (account.balanceConstraint ?? "none") {
    case "debits_must_not_exceed_credits":
      return balance.debitsPostedMinor > balance.creditsPostedMinor
    case "credits_must_not_exceed_debits":
      return balance.creditsPostedMinor > balance.debitsPostedMinor
    case "none":
      return false
  }
}

const validateJournal = (
  input: PostFinancialJournalInput,
): FinancialExecutionOutcome | undefined => {
  if (input.lines.length < 2) {
    return FinancialExecutionRejected.make({ operationId: input.operationId, reason: "unbalanced" })
  }

  let debit = 0n
  let credit = 0n

  for (const line of input.lines) {
    const lineDebit = parseMinor(line.debitMinor)
    const lineCredit = parseMinor(line.creditMinor)

    if (lineDebit > U128_MAX || lineCredit > U128_MAX || lineDebit > 0n === lineCredit > 0n) {
      return FinancialExecutionRejected.make({
        operationId: input.operationId,
        reason: "invalid_amount",
      })
    }

    debit += lineDebit
    credit += lineCredit

    if (debit > U128_MAX || credit > U128_MAX) {
      return FinancialExecutionRejected.make({
        operationId: input.operationId,
        reason: "invalid_amount",
      })
    }
  }

  return journalBalances(input.lines.length, debit, credit)
    ? undefined
    : FinancialExecutionRejected.make({ operationId: input.operationId, reason: "unbalanced" })
}

export const makeFinancialLedgerTestLayer = (options: TestAdapterOptions = {}) =>
  Layer.effect(
    FinancialLedgerPort,
    Effect.sync(() => {
      const accounts = new Map<string, CreateExecutionAccountInput>()

      const balances = new Map<
        string,
        {
          debitsPostedMinor: bigint
          creditsPostedMinor: bigint
        }
      >()

      const operations = new Map<
        string,
        { fingerprint: string; outcome: FinancialExecutionOutcome }
      >()

      const lost = new Set<string>()
      const failedBefore = new Set<string>()
      const unavailableOnce = new Set<string>()

      return {
        authority: "tigerbeetle" as const,
        createExecutionAccount: (input) =>
          Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(CreateExecutionAccountInput)(input)
            const key = accountKey(decoded)
            const existing = accounts.get(key)

            if (existing !== undefined) {
              return sameAccountInput(existing, decoded)
                ? ExecutionAccountAccepted.make({
                    accountId: decoded.accountId,
                    mappingVersion: decoded.mappingVersion,
                    acceptedAt: "0",
                  })
                : ExecutionAccountManualRecovery.make({
                    accountId: decoded.accountId,
                    reason: "mapping_mismatch" as const,
                  })
            }

            accounts.set(key, decoded)
            balances.set(key, { debitsPostedMinor: 0n, creditsPostedMinor: 0n })

            return ExecutionAccountAccepted.make({
              accountId: decoded.accountId,
              mappingVersion: decoded.mappingVersion,
              acceptedAt: "0",
            })
          }),
        expectedTransferIds: (input) =>
          Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(PostFinancialJournalInput)(input)

            return expectedTestTransferIds(decoded)
          }),
        postJournal: (input) =>
          Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(PostFinancialJournalInput)(input)
            const failureKey = operationKey(decoded)

            if (
              options.unavailableFor === decoded.operationId ||
              (options.unavailableOnceFor === decoded.operationId &&
                !unavailableOnce.has(failureKey))
            ) {
              unavailableOnce.add(failureKey)

              return FinancialExecutionUnknown.make({
                operationId: decoded.operationId,
                reason: "unavailable" as const,
              })
            }

            if (
              options.failBeforeSubmissionFor === decoded.operationId &&
              !failedBefore.has(failureKey)
            ) {
              failedBefore.add(failureKey)

              return FinancialExecutionUnknown.make({
                operationId: decoded.operationId,
                reason: "response_lost" as const,
              })
            }

            const validation = validateJournal(decoded)

            if (validation !== undefined) return validation

            const accountInputs = [...accounts.values()].filter(
              (account) =>
                account.tenantId === decoded.tenantId &&
                account.legalEntityId === decoded.legalEntityId &&
                account.currency.toUpperCase() === decoded.currency.toUpperCase() &&
                account.mappingVersion === decoded.mappingVersion,
            )

            const accountIds = new Set(
              accounts
                .values()
                .filter(
                  (account) =>
                    account.tenantId === decoded.tenantId &&
                    account.legalEntityId === decoded.legalEntityId &&
                    account.currency.toUpperCase() === decoded.currency.toUpperCase() &&
                    account.mappingVersion === decoded.mappingVersion,
                )
                .map((account) => account.accountId),
            )

            if (decoded.lines.some((line) => !accountIds.has(line.accountId))) {
              return FinancialExecutionRejected.make({
                operationId: decoded.operationId,
                reason: "invalid_account" as const,
              })
            }

            const key = operationKey(decoded)

            const fingerprint = JSON.stringify({
              journalId: decoded.journalId,
              reference: decoded.reference,
              currency: decoded.currency.toUpperCase(),
              mappingVersion: decoded.mappingVersion,
              lines: normalizeLines(decoded.lines),
            })

            const existing = operations.get(key)

            if (existing !== undefined) {
              if (existing.fingerprint !== fingerprint) {
                return FinancialExecutionManualRecovery.make({
                  operationId: decoded.operationId,
                  reason: "conflicting_replay" as const,
                })
              }

              return existing.outcome
            }

            const pairs = expectedTestTransferIds(decoded)

            const lineBalances = new Map<
              string,
              {
                debitsPostedMinor: bigint
                creditsPostedMinor: bigint
              }
            >()

            for (const line of decoded.lines) {
              const balanceKey = accountKey({
                tenantId: decoded.tenantId,
                legalEntityId: decoded.legalEntityId,
                accountId: line.accountId,
                currency: decoded.currency,
                mappingVersion: decoded.mappingVersion,
              })

              const current = balances.get(balanceKey)

              const account = accountInputs.find(
                (candidate) => candidate.accountId === line.accountId,
              )

              if (current === undefined || account === undefined) continue

              const next = {
                debitsPostedMinor: current.debitsPostedMinor + BigInt(line.debitMinor),
                creditsPostedMinor: current.creditsPostedMinor + BigInt(line.creditMinor),
              }

              if (
                next.debitsPostedMinor > U128_MAX ||
                next.creditsPostedMinor > U128_MAX ||
                violatesConstraint(account, next)
              ) {
                return FinancialExecutionRejected.make({
                  operationId: decoded.operationId,
                  reason: "constraint_violation" as const,
                })
              }

              lineBalances.set(balanceKey, next)
            }

            if (
              pairs.length === 0 ||
              decoded.lines.some((line) => {
                const debit = BigInt(line.debitMinor)

                return (
                  debit > 0n &&
                  decoded.lines.some(
                    (candidate) =>
                      candidate.accountId === line.accountId && BigInt(candidate.creditMinor) > 0n,
                  )
                )
              })
            ) {
              return FinancialExecutionRejected.make({
                operationId: decoded.operationId,
                reason: "constraint_violation" as const,
              })
            }

            for (const [balanceKey, next] of lineBalances) balances.set(balanceKey, next)
            const transferIds = pairs

            const returnedTransferIds =
              options.corruptTransferIdsFor === decoded.operationId
                ? transferIds.map((id, index) => (index === 0 ? `${id}:corrupt` : id))
                : transferIds

            const outcome: FinancialExecutionOutcome = FinancialExecutionAccepted.make({
              operationId: decoded.operationId,
              mappingVersion: decoded.mappingVersion,
              acceptedAt: "0",
              transferCount: returnedTransferIds.length,
              transferIds: returnedTransferIds,
            })

            operations.set(key, { fingerprint, outcome })

            if (options.loseResponseFor === decoded.operationId && !lost.has(key)) {
              lost.add(key)

              return FinancialExecutionUnknown.make({
                operationId: decoded.operationId,
                reason: "response_lost" as const,
              })
            }

            return outcome
          }),
        reconcileJournal: (input) =>
          Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(PostFinancialJournalInput)(input)

            if (options.unavailableFor === decoded.operationId) {
              return FinancialExecutionUnknown.make({
                operationId: decoded.operationId,
                reason: "unavailable" as const,
              })
            }

            const existing = operations.get(operationKey(decoded))

            if (existing === undefined) {
              return FinancialExecutionUnknown.make({
                operationId: decoded.operationId,
                reason: "not_found" as const,
              })
            }

            const fingerprint = JSON.stringify({
              journalId: decoded.journalId,
              reference: decoded.reference,
              currency: decoded.currency.toUpperCase(),
              mappingVersion: decoded.mappingVersion,
              lines: normalizeLines(decoded.lines),
            })

            return existing.fingerprint === fingerprint
              ? existing.outcome
              : FinancialExecutionManualRecovery.make({
                  operationId: decoded.operationId,
                  reason: "conflicting_replay" as const,
                })
          }),
        getBalance: (input) =>
          Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(GetFinancialBalanceInput)(input)

            const exists = [...accounts.values()].some(
              (account) => accountKey(account) === accountKey(decoded),
            )

            const balance = balances.get(accountKey(decoded))

            return exists && balance !== undefined
              ? FinancialBalanceAvailable.make({
                  accountId: decoded.accountId,
                  mappingVersion: decoded.mappingVersion,
                  debitsPendingMinor: "0",
                  debitsPostedMinor: balance.debitsPostedMinor.toString(),
                  creditsPendingMinor: "0",
                  creditsPostedMinor: balance.creditsPostedMinor.toString(),
                })
              : FinancialBalanceNotFound.make({ accountId: decoded.accountId })
          }),
      } satisfies FinancialLedgerPort
    }),
  )
