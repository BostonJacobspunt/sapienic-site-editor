# Sapienic Studio

Sapienic Studio is the website editor Sapienic offers to the businesses it builds websites for. It is a modified
version of **Webstudio** (https://github.com/webstudio-is/webstudio), Copyright © Webstudio, Inc. and its
contributors, and is licensed, like Webstudio, under the **GNU Affero General Public License v3.0 or later**
(see [LICENSE](LICENSE)). There is no warranty; see sections 15 and 16 of the licence.

"Webstudio" is Webstudio, Inc.'s name. Sapienic Studio is not made, endorsed or supported by Webstudio, Inc.

## Source code

The complete source of the version Sapienic runs is this repository, on the `sapienic-studio` branch:
https://github.com/BostonJacobspunt/sapienic-site-editor. The editor's Help menu links here ("Source code").

## What Sapienic changed (AGPL section 5)

Changes made from 2026-12-02 on, on top of Webstudio commit `6ffbee1e2`:

- **Removed** the optional `@webstudio-is/sdk-components-animation` package. It is proprietary (Webstudio, Inc.
  EULA), not AGPL, and is not part of Sapienic Studio. Projects that name its components show them as unknown.
- **Name and mark**: the editor shows "Sapienic Studio" and its own mark instead of Webstudio's name and logo.
  Copyright and licence notices are unchanged.
- **Help menu**: links to this source code, to this notice, and to Webstudio's docs; Webstudio's upgrade offer and
  social links are removed.
- **Sign-in from Sapienic** (`apps/builder/app/routes/auth.sapienic.tsx`, `services/sapienic.server.ts`): a one-time
  code from Sapienic signs a person in as their own editor user and opens their workspace's project, and nothing else.
  Each Sapienic workspace has an editor Workspace holding its project; its people, and guests it shares the site
  with, are members of it (viewers or builders, as Sapienic says at every sign-in). `shared/db/user.server.ts` names
  those users. The workspace's editor user gets a "Sapienic workspace" plan row so that members may open its projects.
- **Service API for Sapienic** (`apps/builder/app/routes/rest.sapienic.*`): create a project from data, read a
  project's data, and receive the current list of people (anyone not listed loses the project), with a shared service
  secret. Sapienic builds the live website from that data with its own code.
- **Publishing through Sapienic** (`builder/features/sapienic-publish.tsx`, `routes/rest.sapienic.publish.ts`): the
  Publish button sends the project to Sapienic, which checks it, reviews it and hosts the live site. Webstudio's own
  publish dialog and its project-link Share button are no longer shown (`builder/shared/topbar.tsx`); their code is
  unchanged.
- **Local development** on plain HTTP under a `*.localhost` host when `SAPIENIC_DEV_HOST` is set (see
  `docs/sapienic-dev.md`); Webstudio's own setup is unchanged when it isn't.
