# Peppe Garage Sale (Firebase web app)

## Context
Sellers in Costa Rica want to publish what they're selling and share one link (mostly on WhatsApp). Signed-in sellers create a garage sale; anonymous visitors browse it and message the seller on WhatsApp. Payment (SINPE Móvil / bank transfer) happens outside the app. Project folder is empty (greenfield, no git).

## Decided by you
- Items are things the seller **sells**. Visitors contact by **WhatsApp**; no cart, reservations or in-app payment.
- Free tier: **1 sale, 20 items**. No self-serve upgrade.
- **Spanish (es-CR)**, prices in **₡** (whole colones).
- **Google sign-in** only. Visitors never sign in.
- **Blaze plan**, photos in Firebase Storage, per-sale WhatsApp **link preview**.
- Sales are reached **only via link**, no directory.
- Seller sets the sale **public** (anyone with the link) or **private** (link + code).

## My calls (reject any when approving)
- Vite + React + TypeScript SPA, `react-router`, `firebase` SDK, plain CSS. No UI kit, no state library, no image library.
- Alternative rejected: Next.js on App Hosting. It gives previews natively but brings SSR for what is one small function here.
- Payment: SINPE and/or IBAN, at least one required, plus holder name. Separate required WhatsApp number (prefilled from SINPE). +506 numbers only.
- Items have a **title** (not in your list, but cards need one), 1–4 photos, price, condition, description, sold flag.
- Condition: Nuevo, Como nuevo, Buen estado, Usado, Para repuestos.
- Sold items still count toward the 20; deleting one frees the slot.
- Private code is 6 digits, auto-generated, seller can change it. It is shown to the seller with a copy button and is **not** added to the share message.
- New sales start **public**. Public/private replaces a separate open/closed switch: to hide a sale, make it private and don't give out the code. No sale deletion in v1.
- Region `us-central1` everywhere (Storage free allowance). Firestore location is permanent.

## Screens
| Route | Who | Content |
|---|---|---|
| `/` | anyone | What it is + "Entrar con Google" |
| `/panel` | seller | Sale form (title, description, payment, WhatsApp, public/private + code), share button, items grid, "7 de 20" |
| `/panel/articulo/:slot` | seller | Item form + photo upload, mark sold, delete |
| `/v/:saleId` | visitor | Sale header, item grid, payment details with copy buttons |
| `/v/:saleId/:slot` | visitor | Photos, price, condition, description, "Escribir por WhatsApp" |

On a private sale both visitor routes show a code entry screen first.

Share: `navigator.share`, falling back to copy link. WhatsApp: `https://wa.me/506XXXXXXXX?text=…` with item title and URL.

## Data model
```
sales/{uid}                 // doc id = owner uid → "1 sale" enforced for free
  title, description, sinpe?, iban?, holderName, whatsapp, visibility, updatedAt
sales/{uid}/private/access  // { code }  owner only
attempts/{uid}              // failed-code counter, server only
sales/{uid}/items/{slot}    // slot "0".."19" → item limit enforced by the id
  title, description, price, condition, sold, photos:[{n,url}], createdAt
users/{uid}                 // optional, console-only: { itemLimit: 50 }
Storage: sales/{uid}/{slot}/{0..3}.jpg
```

**Limit trick:** rules allow creating an item only if its id matches `^(0|[1-9][0-9]*)$` and `int(id) < itemLimit` (default 20). No counter, no function, can't be bypassed with batch writes. The client picks the first free slot. To upgrade someone, add `users/{uid}.itemLimit` in the console.
Mark with a `ponytail:` comment: multiple sales per user would need real sale ids.

## Security rules
- `firestore.rules`: sale `get` if public or owner; **`list` denied** (no enumeration). Items readable if sale public or owner. `private/access` owner only; `attempts/*` no client access. Writes owner-only with key whitelist, types, string lengths, `price >= 0` int, condition enum, ≤4 photos. `users/*` not client-writable.
- `storage.rules`: **no public read** (paths are guessable from the sale link; visitors use the tokenized URL stored in the item). Owner-only read/write/delete, `image/*`, < 1 MB, filename `0..3`, slot under limit (same check, via `firestore.get`). Hard cap of 80 files per free user.
- Known ceiling: photo URLs already seen stay reachable after a sale is made private.

**Private sales** go through a callable function, `openPrivateSale(saleId, code)`, because a short code checked from the browser could be brute-forced. In one transaction it checks the failure counter (10 per 15 min per sale), compares the code, and returns the sale and items. A missing sale and a wrong code give the same error. The code is kept in `sessionStorage`.
`ponytail:` the lock is per sale, so an attacker can temporarily block real visitors; move to per-IP if that happens.

## Files
```
firebase.json, firestore.rules, storage.rules, .env.example
index.html
src/main.tsx            routes + auth state
src/firebase.ts         SDK init, emulator wiring in dev
src/data.ts             all Firestore/Storage reads and writes
src/validate.ts         IBAN (mod-97), CR phone, price formatting, first free slot
src/photo.ts            resize to ≤1280px JPEG with createImageBitmap + canvas
src/pages/{Home,Panel,ItemEdit,Sale,Item}.tsx
src/styles.css          tokens + styles from the design step
functions/index.js      salePreview, openPrivateSale
test/validate.test.ts, test/rules.test.ts, test/functions.test.js
```

**`salePreview`** (2nd gen `onRequest`, `maxInstances: 5`): hosting rewrites `/v/**` to it, then `**` → `/index.html`. It reads the sale and one item photo, fetches the deployed `index.html` from the project's own `web.app` URL (never the request Host header), injects HTML-escaped `og:title/description/image`, and returns it with `s-maxage=300`. Private or missing sale → generic tags (no title or photo leaks).

## Steps
1. **UI/UX design** with the `frontend-design` skill: mobile-first, visitor page first, then seller dashboard and item form, including empty, limit-reached, sold, private code entry, wrong code / locked out, loading and error states. Output a clickable static mockup in `design/`. **Stop for your approval.**
2. Save this plan as `docs/superpowers/specs/2026-12-02-garage-sale-design.md`, `git init`.
3. Scaffold Vite app and Firebase config; run on emulators.
4. Rules + rules tests (tests first).
5. `validate.ts` + tests (tests first).
6. Auth, dashboard, sale form.
7. Item form, photo resize and upload, 20-item limit.
8. Public sale and item pages, WhatsApp, share, copy.
9. `openPrivateSale` + tests (wrong code, lockout), code entry screen.
10. `salePreview` + escaping test.
11. Deploy (asks you first).

## Verification
- `node --test` for validators and preview escaping (Node 26 runs TS natively).
- `firebase emulators:exec` for rules and function tests: non-owner write denied, list sales denied, slot `"20"` and `"01"` denied, private sale/items/code unreadable, unauthenticated photo read by path denied, `users/*` write denied, 11th wrong code locked out.
- Browser pane: private sale shows the code screen; right code opens it, wrong code doesn't.
- Browser pane at mobile width on emulators: sign in → create sale → add item with photos → open link signed out → WhatsApp link correct → fill to 20 and confirm the 21st is blocked.
- After deploy: paste a link into WhatsApp and check the preview card.

## You'll need to do (before step 11)
- Create the Firebase project, upgrade to Blaze, set a budget alert.
- Enable Google sign-in, Firestore and Storage (`us-central1`).
- `firebase login`.

Node 26, Java 21 and Firebase CLI 15.34 are already installed, so everything up to deploy runs locally on emulators. (The Firebase MCP plugin failed to connect in this session; the CLI covers it.)

## Skipped for now
Self-serve paid tier, multiple sales, reservations, search/filters, App Check (add if abused), English.
