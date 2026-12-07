# PBX Discovery

Standalone Aatrox PBX Discovery utility. This repository contains the Discovery consultation workflow only; PBX deployment remains in the separate PBX Builder application.

## Scope retained

- Customer and project consultation
- Sites, departments, users and handsets
- Phone numbers, porting requirements and bulk DID operations
- Department office hours and breaks
- Discovery call-flow canvas and component settings
- Consultation progress, handoff blockers and reasoned overrides
- Customer and engineering handover previews, print/PDF and email drafts
- Existing JSON project import/export and schema migrations
- Shared Aatrox light/dark appearance

The Discovery JSON export remains the machine-readable handover contract for PBX Builder. Offline and Live deployment are deliberately not included in this application.

## Current preview

- Application version: 0.1.0-preview1
- Discovery feature baseline: 5.1.24
- AWS development port: 127.0.0.1:4302
- Persistence: browser-local draft storage, as in the accepted Discovery preview
- PBX access and live writes: none

Use synthetic project data in this preview. Browser-local storage is not a production multi-user persistence layer.

## Run locally

Requires Node.js 20 or later.

~~~bash
npm test
npm run check
npm start
~~~

The static development server listens on port 4302 by default. Health check: /health.

## Run on AWS with Docker

~~~bash
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:4302/health
~~~

The host port is bound to loopback only. The preview does not replace or modify the existing Discovery reference deployment.

## Cloudflare Workers

The Worker entry point and Wrangler configuration are included. Static assets are served through the Workers Assets binding. workers.dev and preview URLs are disabled so an accidental deployment does not create a public unauthenticated endpoint.

Before enabling a production route:
1. Configure the intended hostname.
2. Apply the Cloudflare Access application and Entra ID policy.
3. Confirm the Access boundary and application identity handling.
4. Design and migrate persistent project storage separately; do not silently replace the current JSON handover contract.
5. Re-run the Discovery and PBX Builder import regression suites.

## Tests

~~~bash
npm test
npm run check
~~~

CHANGELOG.md retains the accepted Discovery preview history from the source project.
## Companion application

PBX deployment is maintained separately in the separate `3cx-pbx-builder` repository. The JSON handover contract is documented in `docs/PBX-BUILDER-HANDOVER.md`.