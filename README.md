# Peppe Garage Sale

A seller signs in with Google, lists up to 20 items and shares one link. Visitors browse without an account and write on WhatsApp. A sale is public (anyone with the link) or private (link plus a 6-digit code). The code can be limited to 1 hour, 24 hours or 3 days.

Design notes: [docs/superpowers/specs/2026-12-02-garage-sale-design.md](docs/superpowers/specs/2026-12-02-garage-sale-design.md)

## Run locally

Needs Node, Java 21 and the Firebase CLI. Nothing touches a real project.

```
npm install
npm install --prefix functions
npm run build:emulator
npm run emulators        # app with link previews at http://localhost:5000
npm run dev              # second terminal: live-reload app at http://localhost:5173
```

## Tests

```
npm test                 # validators
npm run test:emu         # security rules and functions (stop the emulators first)
```

## First deploy

1. Create a Firebase project named Peppe Garage Sale (the Google sign-in popup shows this public name), upgrade it to the Blaze plan and set a budget alert.
2. Enable Authentication (Google provider), Firestore and Storage, both in `us-central1`. The Firestore location cannot be changed later.
3. Register a web app and copy its config into `.env.local` (see `.env.example`).
4. `firebase login`, then `firebase use --add`.
5. `firebase deploy`. Accept the prompt that lets Storage rules read Firestore.

The link preview function loads the page from `https://<project-id>.web.app`, so keep the default Hosting site.

## Later deploys

A push to `main` runs the tests and then deploys ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)). It signs in to Google Cloud with Workload Identity Federation and reads these GitHub Actions variables: `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT` and the `VITE_FIREBASE_*` values from `.env.example`.

## Raise a seller's item limit

In the Firestore console create `users/{uid}` with the number field `itemLimit`.
