import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Redacted from "effect/Redacted"
import * as Schema from "effect/Schema"
import * as nodemailer from "nodemailer"

import {
  CommunicationTransportFailure,
  communicationCorrelationHeader,
  EmailSubmission,
  hasCommunicationCorrelationHeader,
  isSmtpAsciiMailbox,
  type EmailTransport,
  type PreparedEmail,
  sha256Hex,
  smtpMessageIdForAttempt,
} from "../../../foundation/mod.ts"

const SmtpSettings = Schema.Struct({
  host: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9.-]+$/)),
  port: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65535 })),
  user: Schema.String.check(Schema.isPattern(/\S/)),
  timeoutMs: Schema.Int.check(Schema.isBetween({ minimum: 1000, maximum: 120000 })),
})

export interface SmtpInvoiceEvaluationConfiguration {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: Redacted.Redacted<string>
  readonly timeoutMs: number
  readonly ca?: string
}

export const SmtpInvoiceEvaluationConfiguration =
  Context.Service<SmtpInvoiceEvaluationConfiguration>("tumaata/SmtpInvoiceEvaluationConfiguration")

const invoiceAddressesAllowed = (message: PreparedEmail) =>
  message.to.length === 1 &&
  message.to[0] !== undefined &&
  message.cc.length === 0 &&
  message.bcc.length === 0 &&
  isSmtpAsciiMailbox(message.to[0].address) &&
  isSmtpAsciiMailbox(message.sender.address) &&
  (message.sender.replyTo === undefined || isSmtpAsciiMailbox(message.sender.replyTo))

const invoiceAttachmentAllowed = (message: PreparedEmail) => {
  const attachment = message.attachments[0]

  return (
    message.attachments.length === 1 &&
    attachment !== undefined &&
    attachment.filename === "invoice.pdf" &&
    attachment.mediaType === "application/pdf" &&
    attachment.disposition === "attachment" &&
    attachment.contentId === undefined
  )
}

const acceptedForEnvelope = (
  result: {
    envelope: { from: string | false; to: string[] }
    accepted: string[]
    rejected: string[]
  },
  from: string,
  to: string,
) =>
  result.envelope.from === from &&
  result.envelope.to.length === 1 &&
  result.envelope.to[0] === to &&
  result.accepted.length === 1 &&
  result.accepted[0] === to &&
  result.rejected.length === 0

const failure = () =>
  new CommunicationTransportFailure({
    providerId: "smtp",
    kind: "unknown",
    reason: "SMTP submission could not be confirmed",
    cause: null,
  })

const submissionMessageId = (submission: EmailSubmission) => {
  const expected = smtpMessageIdForAttempt(submission.attemptId, submission.message.sender.address)
  const messageId = submission.smtpMessageId ?? expected

  return messageId === expected ? Effect.succeed(messageId) : Effect.fail(failure())
}

/** Candidate for evaluation only. It is not composed into the production worker. */
export const makeSmtpInvoiceEvaluationTransport = Effect.gen(function* () {
  const configuration = yield* SmtpInvoiceEvaluationConfiguration
  const settings = yield* Schema.decodeUnknownEffect(SmtpSettings)(configuration)

  const send: EmailTransport["send"] = Effect.fn("SmtpInvoiceEvaluation.send")(function* (input) {
    const submission = yield* Schema.decodeUnknownEffect(EmailSubmission)(input)
    const message = submission.message
    const recipient = message.to[0]
    const attachment = message.attachments[0]
    const bytes = submission.attachments[0]

    if (
      recipient === undefined ||
      attachment === undefined ||
      bytes === undefined ||
      !invoiceAddressesAllowed(message) ||
      !invoiceAttachmentAllowed(message) ||
      !hasCommunicationCorrelationHeader(message)
    )
      return yield* Effect.fail(failure())

    const content = Uint8Array.from(bytes.content)

    if ((yield* sha256Hex(content).pipe(Effect.mapError(failure))) !== bytes.contentHash)
      return yield* Effect.fail(failure())

    const messageId = yield* submissionMessageId(submission)

    const transport = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: true,
      auth: { user: settings.user, pass: Redacted.value(configuration.password) },
      tls: {
        minVersion: "TLSv1.2",
        ca: configuration.ca,
      },
      connectionTimeout: settings.timeoutMs,
      greetingTimeout: settings.timeoutMs,
      socketTimeout: settings.timeoutMs,
      disableFileAccess: true,
      disableUrlAccess: true,
    })

    const result = yield* Effect.tryPromise({
      try: (signal) =>
        transport.sendMail({
          from: { address: message.sender.address, name: message.sender.displayName ?? "" },
          to: [{ address: recipient.address, name: recipient.displayName ?? "" }],
          replyTo: message.sender.replyTo,
          envelope: { from: message.sender.address, to: [recipient.address] },
          messageId,
          subject: message.subject,
          html: message.html,
          text: message.text,
          headers: { [communicationCorrelationHeader]: message.communicationId },
          attachments: [
            {
              filename: attachment.filename,
              contentType: attachment.mediaType,
              content: Buffer.from(content),
            },
          ],
          signal: AbortSignal.any([signal, AbortSignal.timeout(settings.timeoutMs)]),
        }),
      catch: failure,
    })

    if (!acceptedForEnvelope(result, message.sender.address, recipient.address))
      return yield* Effect.fail(failure())

    return {
      communicationId: message.communicationId,
      attemptId: submission.attemptId,
      providerId: "smtp",
      status: "accepted" as const,
      providerMessageId: null,
      observedAt: new Date().toISOString(),
    }
  })

  return { send } satisfies EmailTransport
})
