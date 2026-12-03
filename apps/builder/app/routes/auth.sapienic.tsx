/**
 * GET /auth/sapienic?code=… — sign-in from a Sapienic workspace (services/sapienic.server.ts).
 * The code is redeemed with Sapienic server to server, once; the browser lands in the workspace's own project.
 */
import type { LoaderFunctionArgs } from "@remix-run/server-runtime";
import { authenticator } from "~/services/auth.server";
import { sessionStorage } from "~/services/session.server";
import { builderUrl, isDashboard, loginPath } from "~/shared/router-utils";
import { redirect, setNoStoreToRedirect } from "~/services/no-store-redirect";
import {
  assertOwnProject,
  contextAsUser,
  ensureWorkspaceUser,
  redeemCode,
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
  const userId = await ensureWorkspaceUser(request, handoff.workspace_key);
  const ctx = await contextAsUser(request, userId);
  await assertOwnProject(ctx, userId, handoff.project_id);

  // A fresh session (any earlier one in this browser is replaced, so one workspace never sees another's).
  const session = await sessionStorage.getSession();
  session.set(authenticator.sessionKey, { userId, createdAt: Date.now() });
  const response = redirect(
    builderUrl({
      projectId: handoff.project_id,
      origin: new URL(request.url).origin,
    })
  );
  response.headers.append(
    "Set-Cookie",
    await sessionStorage.commitSession(session)
  );
  return setNoStoreToRedirect(response);
};
