/**
 * GET /auth/sapienic?code=… — sign-in from Sapienic (services/sapienic.server.ts).
 * The code is redeemed with Sapienic server to server, once. The browser signs in as that person's own editor user,
 * a member of the workspace's editor Workspace with the relation Sapienic gave, and lands in the project.
 */
import type { LoaderFunctionArgs } from "@remix-run/server-runtime";
import { authenticator } from "~/services/auth.server";
import { sessionStorage } from "~/services/session.server";
import { builderUrl, isDashboard, loginPath } from "~/shared/router-utils";
import { redirect, setNoStoreToRedirect } from "~/services/no-store-redirect";
import {
  assertOwnProject,
  contextAsUser,
  ensureEditorWorkspace,
  ensurePersonUser,
  ensureProjectInWorkspace,
  ensureWorkspaceUser,
  redeemCode,
  setMember,
} from "~/services/sapienic.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (isDashboard(request) === false) {
    throw new Response("Not Found", { status: 404 });
  }
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const handoff = await redeemCode(code).catch(() => null);
  if (handoff === null) {
    return redirect(
      loginPath({
        error: "sapienic",
        message:
          "This sign-in link has expired. Open the editor again from your Sapienic workspace.",
      })
    );
  }
  const ownerId = await ensureWorkspaceUser(request, handoff.workspace_key);
  const ctx = await contextAsUser(request, ownerId);
  await assertOwnProject(ctx, ownerId, handoff.project_id);
  const workspaceId = await ensureEditorWorkspace(ctx, ownerId);
  await ensureProjectInWorkspace(ctx, handoff.project_id, workspaceId);
  const userId = await ensurePersonUser(
    request,
    handoff.person_key,
    handoff.name
  );
  await setMember(ctx, workspaceId, userId, handoff.relation);

  // A fresh session (any earlier one in this browser is replaced, so one person never acts as another).
  const session = await sessionStorage.getSession();
  session.set(authenticator.sessionKey, { userId, createdAt: Date.now() });
  // Through the project host's own re-login (/auth/ws), so a session left there by someone else who used this
  // browser is replaced by this person's.
  const builder = new URL(
    builderUrl({
      projectId: handoff.project_id,
      origin: new URL(request.url).origin,
    })
  );
  const response = redirect(
    new URL("/auth/ws?returnTo=%2F", builder.origin).href
  );
  response.headers.append(
    "Set-Cookie",
    await sessionStorage.commitSession(session)
  );
  return setNoStoreToRedirect(response);
};
