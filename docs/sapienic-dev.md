# Sapienic Studio: running it locally

Sapienic Studio is a fork of Webstudio (AGPL-3.0-or-later; see `LICENSE` and `NOTICE.md`). It is the website
editor for Sapienic workspaces. Sapienic builds the live sites itself from this editor's data, over HTTP. Nothing
from Sapienic's code is in this repository.

## What changed from Webstudio

See `NOTICE.md` for the full list. In short:

- The proprietary `@webstudio-is/sdk-components-animation` package is removed, along with every reference to it.
- The interface is rebranded "Sapienic Studio". The menu has "Source code" and "About and licence" links (keep them).
- The "Upgrade to Pro" menu item is removed.
- The Sapienic bridge:
  - `app/services/sapienic.server.ts`
  - `app/routes/auth.sapienic.tsx`
  - `app/routes/rest.sapienic.create.ts`
  - `app/routes/rest.sapienic.data.$projectId.ts`
- Local development over plain HTTP on `*.localhost`, active only when `SAPIENIC_DEV_HOST` is set:
  - `packages/protocol/src/builder-api/url.ts`
  - `apps/builder/vite.config.ts`
  - `app/services/auth.server.ts`
  - `patches/@remix-run__dev.patch`
- Database ports are bound to 127.0.0.1 (`apps/builder/backend/compose.yaml`).

## Run it

Needs Node 22 or newer, pnpm 9.14 (`corepack pnpm@9.14.4`) and Docker.

1. Create `apps/builder/.env.development` (it is gitignored; `chmod 600` it) with your own random values:

   ```
   AUTH_SECRET=<random, 32+ chars>
   TRPC_SERVER_API_TOKEN=<random>
   AUTH_WS_CLIENT_ID=<random>
   AUTH_WS_CLIENT_SECRET=<random>
   DEV_LOGIN=false
   POSTGRES_PASSWORD=<random>
   DATABASE_URL=postgresql://supabase_admin:<POSTGRES_PASSWORD>@127.0.0.1:55432/webstudio
   DIRECT_URL=postgresql://supabase_admin:<POSTGRES_PASSWORD>@127.0.0.1:55432/webstudio
   POSTGREST_URL=http://127.0.0.1:55433
   SAPIENIC_SERVICE_SECRET=<random, 32+ chars; the same value as Sapienic's SITE_EDITOR_SECRET>
   SAPIENIC_URL=http://127.0.0.1:4950
   ```

   Webstudio's committed `apps/builder/.env` holds well-known defaults, such as `AUTH_SECRET=0000` and a service
   token that can read every project. Always override them.

2. Start Postgres and PostgREST: `apps/builder/dev/run-local.sh`, or the compose files in `apps/builder/backend`.
   Both bind to 127.0.0.1. The schema snapshot in `apps/builder/e2e/schema` loads on first start.
3. Run `pnpm install`, then `pnpm build`.
4. Run `SAPIENIC_DEV_HOST=sapienic-studio.localhost NODE_OPTIONS=--dns-result-order=ipv4first pnpm --filter=@webstudio-is/builder dev`.
5. Open it from Sapienic: start Sapienic with
   - `SITE_EDITOR_URL=http://sapienic-studio.localhost:5173`
   - `SITE_EDITOR_API=http://127.0.0.1:5173`
   - `SITE_EDITOR_SECRET=<the same secret>`

   Then in the website Studio go to Pages, then "Full editor", then "Open the full editor".

Each project opens on its own subdomain (`p-<id>.sapienic-studio.localhost`). Browsers send `*.localhost` to
loopback and treat it as a secure context, so the editor's `__Host-` cookies work over http there.

## Service routes (for Sapienic only)

Every call carries `Authorization: Bearer <SAPIENIC_SERVICE_SECRET>`.

- `POST /rest/sapienic/create` `{ workspace_key, title, build }`. Creates a project owned by that workspace's editor
  user from a serialized build, and returns `{ project_id }`.
- `GET /rest/sapienic/data/:projectId?workspace_key=…`. Returns the project's pages, instances, props, styles,
  breakpoints and image assets. Answers 404 unless the workspace's editor user owns the project.
- `GET /auth/sapienic?code=…` (browser). Redeems a one-time code with Sapienic and signs the browser in as that
  workspace's editor user. Then it opens the workspace's project.
