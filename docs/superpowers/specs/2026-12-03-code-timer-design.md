# Timer on the private code

Size: small change.

## Intent
Let the seller share a private sale for a limited time, so the code stops working on its own.

## Goals and non-goals
- Seller picks **1 hora**, **24 horas**, **3 días** or **Sin límite**.
- Not included: exact end date, closing public sales, cutting off pages already open, revoking photo URLs already seen.

## Approaches
- **A. Store the timer next to the code and check it in `openPrivateSale` (chosen).** No new services; enforced on the server.
- **B. Scheduled job that changes the code.** Another cloud job, and the code stays open until it runs.
- Ruled out: Firestore TTL, which can delete many hours late.

## Behaviour
- Tapping a duration starts the timer; tapping it again restarts it.
- **Cambiar código** restarts the timer with the same duration.
- Panel (private sales) shows the chips under the code, then `Vence el 4 dic, 5:00 p. m.`, or after the deadline `El código venció. Elija un tiempo para reactivarlo.`
- Right code after the deadline: visitor sees `Este código ya venció.` and the saved code is forgotten. It does not count as a failed attempt.
- Wrong code and lockout behave as today, expired or not.
- An expired sale stays private. Switching to public and back does not reset the timer.
- Existing private sales and new sales are **Sin límite**.

## How
- `sales/{uid}/private/access`: `{ code }` (no limit) or `{ code, hours, startedAt }`.
- `firestore.rules`: allow exactly those two shapes; `hours in [1, 24, 72]`, `startedAt == request.time` (the seller's phone clock is never trusted).
- `functions/lib.js` `openSale`: after the code matches, return `expired` if `now >= startedAt + hours`.
- `functions/index.js`: `expired` throws `failed-precondition`.
- `src/data.ts`: read and write the timer; map that error to `expired`.
- `src/pages/Panel.tsx`, `src/pages/Visitor.tsx`: the chips and messages above.

## Checks
- `test/functions.test.js`: opens just before the deadline, `expired` at it, wrong code still `wrong`.
- `test/rules.test.ts`: both shapes accepted; other `hours` values and a client-chosen `startedAt` denied.
- Browser pane on emulators: pick a duration, see the deadline; expired code shows the message.

## Left to the builder
Layout and exact styling of the chips (reuse the existing `.chips`).
