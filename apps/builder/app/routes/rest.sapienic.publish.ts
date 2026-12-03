/**
 * POST /rest/sapienic/publish (on the project's builder host) — the editor's Publish button
 * (builder/features/sapienic-publish). The signed-in person's pages go to Sapienic, which builds the live site with
 * its own renderer, checks it and publishes it through its own review on Sapienic's hosting. Nothing is published
 * by the editor itself.
 *
 * Sapienic decides what the person may do: members who can edit the website send it to be published; guests and
 * people who can only look save it to the draft (or are refused).
 */
import { json, type ActionFunctionArgs } from "@remix-run/server-runtime";
import { parseBuilderUrl } from "@webstudio-is/protocol";
import { authorizeProject } from "@webstudio-is/trpc-interface/index.server";
import { preventCrossOriginCookie } from "~/services/no-cross-origin-cookie";
import { checkCsrf } from "~/services/csrf-session.server";
import { createContext } from "~/shared/context.server";
import {
  personKeyOfEmail,
  publishToSapienic,
  workspaceKeyOfEmail,
} from "~/services/sapienic.server";

const reply = (status: number, body: Record<string, unknown>) =>
  json(body, { status, headers: { "cache-control": "no-store" } });

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") throw new Response(null, { status: 405 });
  preventCrossOriginCookie(request);
  const { projectId } = parseBuilderUrl(request.url);
  if (projectId === undefined) return reply(404, { error: "Not found." });

  const ctx = await createContext(request);
  if (ctx.authorization.type !== "user") {
    return reply(401, { error: "Sign in again from Sapienic." });
  }
  if (
    (await authorizeProject.hasProjectPermit(
      { projectId, permit: "edit" },
      ctx
    )) === false
  ) {
    return reply(403, {
      error: "You can look at this website, not publish it.",
    });
  }
  await checkCsrf(request);

  const db = ctx.postgrest.client;
  const me = await db
    .from("User")
    .select("email")
    .eq("id", ctx.authorization.userId)
    .single();
  const project = await db
    .from("Project")
    .select("userId, isDeleted")
    .eq("id", projectId)
    .single();
  if (me.error || project.error || project.data.isDeleted) {
    return reply(404, { error: "Not found." });
  }
  const owner = await db
    .from("User")
    .select("email")
    .eq("id", project.data.userId ?? "")
    .single();
  const person_key = personKeyOfEmail(me.data.email);
  const workspace_key = workspaceKeyOfEmail(owner.data?.email);
  if (person_key === null || workspace_key === null) {
    return reply(409, {
      error: "Open the editor from Sapienic again, then publish.",
    });
  }

  try {
    const r = await publishToSapienic({
      workspace_key,
      person_key,
      project_id: projectId,
    });
    // Only what the button shows goes back to the browser.
    const b = r.body;
    const pick = {
      status: typeof b.status === "string" ? b.status : undefined,
      message: typeof b.message === "string" ? b.message : undefined,
      error: typeof b.error === "string" ? b.error : undefined,
      next_url:
        typeof b.next_url === "string" &&
        /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(b.next_url)
          ? b.next_url
          : undefined,
      notes: Array.isArray(b.notes)
        ? b.notes.filter((n): n is string => typeof n === "string").slice(0, 10)
        : [],
    };
    return reply(r.status, pick);
  } catch {
    return reply(502, {
      error: "Sapienic didn't answer. Try again in a minute.",
    });
  }
};
