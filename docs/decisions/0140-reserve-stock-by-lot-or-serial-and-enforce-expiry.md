# ADR-0140: Reserve Stock by Lot or Serial and Enforce Expiry

- Status: Proposed
- Date: 2026-11-29
- Amends: ADR-0131 (point 8, reservations hold a quantity and expiry is not enforced)
- Compatible with: ADR-0101, ADR-0137
- Supersedes: None
- Superseded by: None
- Changes: None

> **Related documents**
>
> - ADR index: [`./README.md`](./README.md)
> - Lot and serial tracking: [`./0131-adopt-lot-and-serial-tracking.md`](./0131-adopt-lot-and-serial-tracking.md)
> - Tracked movement: [`./0137-move-tracked-stock-through-transfers-counts-and-adjustments.md`](./0137-move-tracked-stock-through-transfers-counts-and-adjustments.md)

## Context

A reservation holds a quantity of an item in a warehouse. For a tracked item nothing says which lot or
serial is held, so a second delivery can take the one a first order expected, and fulfilling a
reservation of a tracked item now fails with `TrackedIdentityRequired` (ADR-0137). Expiry is stored
and never checked, so expired stock can be delivered.

## Decision (proposed)

1. **A reservation of a tracked item may name lots with quantities, or serials**, stored with it. A
   named lot or serial is not available to another reservation or movement. A reservation without
   identity stays a quantity hold.
2. **Fulfilment takes the reserved identity.** A reservation that named identity moves it; one that did
   not takes identity at fulfilment.
3. **An expired lot cannot be delivered or reserved.** A lot whose expiry date is before the movement's
   business date fails with a new `LotExpired` error. Counts, adjustments, transfers, and purchase
   returns may still move expired stock, so it can be removed.
4. **No automatic picking.** The caller names lots; first-expired-first-out stays out.

## Alternatives Considered

- **Reserve only quantities and check at delivery.** Rejected: two orders can expect one serial.
- **Warn instead of refuse for expiry.** Rejected as the default because a warning is not a control;
  the owner may choose it.

## Questions for the owner

1. Refuse expired lots (proposed) or warn?
2. Is a lot's expiry date inclusive, so it can still be delivered on that day (proposed: yes)?
3. Should reservations by identity be required for tracked items, or optional (proposed)?

## Validation

- A reserved serial cannot be delivered, transferred, or reserved by another command.
- A delivery of an expired lot fails before anything is written; an adjustment removes it.
