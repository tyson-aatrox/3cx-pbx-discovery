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
- Operator-recorded customer approvals, historical snapshots, change comparison and withdrawal
- Existing JSON project import/export and schema migrations
- Shared Aatrox light/dark appearance

The full Discovery project export (schema 20) includes approval history. Review & export provides separate schema 19 requirements exports for PBX Builder compatibility, including the latest active approved snapshot and a clearly labelled draft export. Offline and Live deployment are deliberately not included in this application.

## Current preview

- Application and Worker name: pbx-discovery
- Application version: 5.1.41
- Discovery feature baseline: 5.1.41
- AWS development port: 127.0.0.1:4302
- Persistence: browser-local draft storage, as in the accepted Discovery preview
- PBX access and live writes: none

Use synthetic project data in this preview. Browser-local storage is not a production multi-user persistence layer.

## Run locally

Requires Node.js 22.12.0 or later.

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

The Worker entry point and Wrangler configuration are included. Static assets are served through the Workers Assets binding.

- Worker name: pbx-discovery
- Development URL: https://pbx-discovery.<account-subdomain>.workers.dev
- Preview URLs remain disabled.
- The workers.dev route is enabled for Access-protected testing. Worker-specific Cloudflare Access must remain enabled for all traffic.

### Access rollout

1. Deploy the Worker with workers.dev disabled to create the correctly named Worker.
2. In the Cloudflare dashboard, open Workers & Pages > pbx-discovery > Settings/Access.
3. Enable Worker Access for All traffic.
4. Add an Allow policy restricted to explicitly authorised identities.
5. Save and verify the Worker-specific Access policy.
6. Only then set workers_dev to true and deploy again.
7. Verify unauthenticated requests are challenged and authenticated requests can load the application.

The previous Worker name, 3cx-pbx-discovery, is not the production application name. Do not rely on its Worker-specific Access policy for pbx-discovery.

### Production readiness

Before opening access:
1. Configure and verify Cloudflare Access and Entra ID policy.
2. Design and migrate persistent project storage separately; do not silently replace the current JSON handover contract.
3. Re-run the Discovery and PBX Builder import regression suites.

## Tests

~~~bash
npm test
npm run check
~~~

CHANGELOG.md retains the accepted Discovery preview history from the source project.

## Companion application

PBX deployment is maintained in the separate `3cx-pbx-builder` repository. The JSON handover contract is documented in `docs/PBX-BUILDER-HANDOVER.md`.
