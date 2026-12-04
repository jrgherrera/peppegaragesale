# Private Code Timer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the seller make the private code stop working after a preset time.

**Architecture:** The timer lives beside the code in `sales/{uid}/private/access`. Rules force `startedAt` to server time, and `openSale` compares it with the server clock.

**Tech Stack:** React + TypeScript, Firebase (Firestore rules, callable function), `node --test`.

**Spec:** [docs/superpowers/specs/2026-12-03-code-timer-design.md](../specs/2026-12-03-code-timer-design.md)

## Global Constraints

- Durations: **1 hora** (1), **24 horas** (24), **3 días** (72), **Sin límite** (no timer fields).
- Access doc is `{ code }` or `{ code, hours, startedAt }`. Nothing else.
- Existing and new private sales are **Sin límite**.
- No new dependencies, services or scheduled jobs.
- UI copy in Spanish (es-CR), exactly as quoted below.
- Work on branch `code-timer`. Do not deploy.

## Review Focus

- Tapping the **already selected** duration must restart it. A radio's `onChange` does not fire then (Task 2, step 3).
- The expired screen must still accept a new code, since the seller may have changed it (Task 2, step 3).
- Changing the code after the deadline must reopen the sale for the same duration (Task 2, step 4).
- Switching Pública and back to Privada must keep the deadline (Task 2, step 4).
- A locked-out sale that has also expired stays `locked` (Task 1, step 1).

---

### Task 1: Server check and rules

**Files:**
- Modify: `functions/lib.js` (`openSale`), `functions/index.js` (`openPrivateSale`), `firestore.rules` (`match /private/access`)
- Test: `test/functions.test.js`, `test/rules.test.ts`

**Interfaces:**
- Produces: access doc `{ code: string, hours?: 1|24|72, startedAt?: Timestamp }`
- Produces: `openSale(db, saleId, code, now)` may return `{ status: 'expired' }`
- Produces: `openPrivateSale` throws `HttpsError('failed-precondition', 'Código vencido')`

- [ ] **Step 1: Write the failing tests**

In `test/functions.test.js`:

```js
const HOUR = 60 * MIN
const timed = () => db.doc('sales/ana/private/access').set({ code: '123456', hours: 1, startedAt: new Date(0) })

test('a timed code opens until its deadline, then is expired', async () => {
  await timed()
  assert.equal((await openSale(db, 'ana', '123456', HOUR - 1)).status, 'ok')
  assert.deepEqual(await openSale(db, 'ana', '123456', HOUR), { status: 'expired' })
})

test('after the deadline a wrong code is still just wrong, and the right one does not count as a failure', async () => {
  await timed()
  for (let i = 0; i < 20; i++) assert.equal((await openSale(db, 'ana', '123456', HOUR)).status, 'expired')
  assert.equal((await openSale(db, 'ana', '000000', HOUR)).status, 'wrong')
})

test('lockout wins over expired', async () => {
  await timed()
  for (let i = 0; i < 10; i++) await openSale(db, 'ana', '000000', HOUR)
  assert.equal((await openSale(db, 'ana', '123456', HOUR)).status, 'locked')
})
```

In `test/rules.test.ts` (add `Timestamp` to the `firebase/firestore` import):

```ts
test('the code timer has a fixed shape and starts at server time', async () => {
  const access = doc(owner().firestore(), 'sales/ana/private/access')
  const code = '123456'
  for (const hours of [1, 24, 72]) await assertSucceeds(setDoc(access, { code, hours, startedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(access, { code }))
  for (const bad of [
    { code, hours: 2, startedAt: serverTimestamp() },
    { code, hours: 24 },
    { code, startedAt: serverTimestamp() },
    { code, hours: 24, startedAt: Timestamp.fromMillis(Date.now() + 86_400_000) },
    { code, hours: 24, startedAt: serverTimestamp(), extra: 1 },
  ]) await assertFails(setDoc(access, bad))
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:emu` (emulators stopped)
Expected: FAIL on the new expiry tests (`ok` instead of `expired`) and the new rules test (timed write denied).

- [ ] **Step 3: Implement**

- `openSale`: inside the transaction, when the code matches, return `'expired'` if `hours` is set and `now >= startedAt.toMillis() + hours * 3_600_000`, else `'ok'`. The existing lock check stays first; `expired` writes no attempt.
- `openPrivateSale`: map `expired` to the error above.
- `firestore.rules`: `allow write` for the owner when the code matches `^[0-9]{6}$` and either keys are only `code`, or keys are exactly `code`, `hours`, `startedAt` with `hours in [1, 24, 72]` and `startedAt == request.time`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test:emu`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add functions firestore.rules test
git commit -m "Expire private sale codes on the server"
```

### Task 2: Seller chips and visitor message

**Files:**
- Modify: `src/data.ts`, `src/pages/Panel.tsx` (`Privacy`), `src/pages/Visitor.tsx` (`CodeGate`, `load`), `README.md` (intro line)

**Interfaces:**
- Consumes: access doc shape and `functions/failed-precondition` from Task 1
- Produces: `setCode(uid: string, code: string, hours: number)`, where `0` means no timer and writes only `{ code }`
- Produces: `getSeller` also returns `hours: number` (0 if none) and `deadline: number | null` (ms)
- Produces: `Visit` status gains `'expired'`

- [ ] **Step 1: Data layer (`src/data.ts`)**

`setCode` writes `startedAt: serverTimestamp()`. `deadline` is `startedAt.toMillis() + hours * 3_600_000`. `visitSale` maps `functions/failed-precondition` to `{ status: 'expired' }`.

- [ ] **Step 2: Typecheck to find the callers**

Run: `npm run build`
Expected: FAIL at the `setCode` call in `Panel.tsx`.

- [ ] **Step 3: Screens**

`Privacy`, private sales only, below the code:
- `fieldset` with legend `Vence`, radios in `.chips`: `1 hora`, `24 horas`, `3 días`, `Sin límite`. The checked one is `hours`.
- Save from `onClick` (with `readOnly`), not `onChange`, so tapping the selected chip restarts it. Go through the existing `run()`.
- With a deadline ahead: `Vence el {date}`, formatted with `toLocaleString('es-CR', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })`.
- With a deadline passed: `El código venció. Elija un tiempo para reactivarlo.` in `.note`.
- `Cambiar código` calls `setCode(uid, newCode(), hours)`.

`Visitor`:
- On `expired`, remove the stored code, as for `wrong`.
- `CodeGate` shows `Este código ya venció.` in `.alert`, and keeps the input and button.

- [ ] **Step 4: Verify**

Run: `npm run build && npm test && npm run test:emu`
Expected: build succeeds, all tests PASS.

Then start the `emulators` launch config and, at mobile width with a test account on the auth emulator:
1. Make the sale private. `Sin límite` is selected.
2. Tap `1 hora`; a deadline about an hour ahead appears. Wait a minute, tap it again; the deadline moves.
3. Switch to `Pública` and back; the deadline is unchanged.
4. Open the visitor link with the code: the sale shows.
5. Set `startedAt` two hours back through the Firestore emulator's REST API (`Authorization: Bearer owner`). Reload the visitor page: `Este código ya venció.`, input still there. Reload the panel: the expired note.
6. Tap `Cambiar código`: the new code opens the sale and the deadline is an hour ahead.

- [ ] **Step 5: README and commit**

In the README intro, say the private code can be limited to 1 hour, 24 hours or 3 days.

```bash
git add src README.md
git commit -m "Let sellers put a timer on the private code"
```
