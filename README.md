# DabbaBol

A voice-first packing list for home tiffin kitchens. Speak a lunch order change, clarify a customer, review the quantities, and confirm the dated packing list.

Built for Scaler × Wispr Flow, India Runs on Voice 2026, in the Livelihoods and small business theme.

## Start with Docker

Requires Docker Desktop with its Linux engine running, or Docker Engine with Compose.

```sh
docker compose up --build -d
```

Open http://localhost:4173. No API keys, credentials, package downloads, or environment files are required by the app. The first Docker build downloads the Node 22 Alpine base image. Stop the container with `docker compose down`.

Alternatively, with Node 22 installed, run `npm start` or `node server.mjs`. There are no npm dependencies to install.

## Try the complete flow

1. Open the app in Chrome or Edge. Choose **Reset demo** if the sample list was previously changed.
2. Tap the microphone and say “Aaj Meera ka ek dabba kam, Arjun ka ek extra.” You can also dictate with Wispr Flow in the text field and press Send, or use **Two order changes**.
3. The app asks which Meera. Say or type “Shah wali,” or select Meera Shah.
4. Review the dated preview. Say “haan” or choose **Haan, confirm**.
5. The list shows Meera Shah 1, Meera Rao 1 and Arjun Das 2. The total remains four.
6. Reload to verify persistence. Choose Tomorrow to see regular quantities 2, 1 and 1.

Try “Arjun ka extra” to trigger a quantity clarification. “Rehne do” cancels a pending change. “Kal Arjun ka ek extra” proposes a change for tomorrow. “Meera Shah ke sirf do dabbe” sets a final count. Roman Hindi, Devanagari Hindi, numerals and mixed-language phrases are supported within this command vocabulary.

## Implementation

- `dist/engine.js` matches known names, interprets quantities and dates, prepares changes, and validates confirmation transactions. It uses deterministic rules, with no paid model or service key.
- `dist/app.js` manages the conversation, Web Speech recognition and synthesis, confirmation UI, and local persistence.
- `dist/index.html` and `dist/style.css` provide the responsive kitchen interface.
- `server.mjs` serves static assets using Node's standard library.
- Browser Web Locks serialize saves across tabs. Revision checks reject outdated previews. Transaction IDs prevent repeated confirmation from applying twice.
- Each browser stores its own sample kitchen in localStorage. The regular roster is immutable and date-specific overrides are saved separately. History retains the last 50 confirmations.

## Scope and dependencies

The prototype has three seeded customers and handles one lunch date per conversation. It provides an end-to-end demo of the core packing flow. Customer onboarding, shared staff accounts, delivery, payments and WhatsApp import are future work.

Microphone recognition depends on the browser's Web Speech service, microphone permission, HTTPS or localhost, and usually an internet connection. Browser vendors may process the audio remotely. Recognition quality varies with accent, noise and device. The app keeps a typed/Wispr-dictated input path available. Wispr is an external dictation app and requires no SDK integration here. Speech synthesis uses voices available on the device. The UI uses Google Fonts with a system-font fallback.

The deterministic parser recognizes a bounded vocabulary and asks for clarification when a name, quantity or phrase is unclear. It cannot guarantee correctness of every confidently misrecognized utterance, so the confirmation preview includes full customer names, service date and final quantities. “Kal” means tomorrow in this future-order workflow. Data is device-local and does not synchronize between kitchens or devices. Use sample data for the demo.

## Validation

```sh
npm run check
npm test
```

The Node tests cover duplicate names, mixed scripts, self-correction, missing quantities, unknown customers, range checks, repeat confirmation, conflicting saves, and tomorrow's regular orders. Browser checks cover the same core user journey through the normal UI, persistence after reload and cancellation.

Live microphone recognition requires testing with a human speaker and permission on the target device. Text-driven browser checks exercise the conversation and state changes, but do not measure acoustic accuracy.

## Hackathon submission

Use a public GitHub copy of this source, a public/unlisted YouTube walkthrough of at most three minutes, and a PDF pitch deck. The prototype's private Sites preview is for owner review. A judge-facing live link must be publicly accessible if included. Final submission is a separate action in the Scaler dashboard.
