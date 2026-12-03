/**
 * POST /rest/sapienic/create — Sapienic creates a workspace's project from data (services/sapienic.server.ts), in
 * the workspace's editor Workspace, so its people (members) can open it.
 * Body: { workspace_key, title, build: { pages, instances, props, styles, styleSources, styleSourceSelections,
 * breakpoints } } in the editor's own serialized form. The editor's import checks it like any imported bundle.
 */
import { json, type ActionFunctionArgs } from "@remix-run/server-runtime";
import { createId } from "@webstudio-is/sdk";
import * as projectApi from "@webstudio-is/project/index.server";
import { loadDevBuildByProjectId } from "@webstudio-is/project-build/server";
import { loadProjectBundleByBuildId } from "~/shared/db";
import { importPublishedProjectBundle } from "~/services/project-import.server";
import {
  assertSapienicService,
  contextAsUser,
  ensureEditorWorkspace,
  ensureWorkspaceUser,
  workspaceKey,
} from "~/services/sapienic.server";

const MAX_BYTES = 8 * 1024 * 1024;
const FIELDS = [
  "pages",
  "instances",
  "props",
  "styles",
  "styleSources",
  "styleSourceSelections",
  "breakpoints",
] as const;

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") throw new Response(null, { status: 405 });
  assertSapienicService(request);
  const text = await request.text();
  if (text.length > MAX_BYTES) throw new Response(null, { status: 413 });
  const body = JSON.parse(text) as Record<string, unknown>;
  const key = workspaceKey(body.workspace_key);
  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 100)
      : "Website";
  const build = body.build as Record<string, unknown> | undefined;
  if (!build || FIELDS.some((f) => build[f] === undefined)) {
    return json({ error: "build is incomplete." }, { status: 400 });
  }

  const userId = await ensureWorkspaceUser(request, key);
  const ctx = await contextAsUser(request, userId);
  const workspaceId = await ensureEditorWorkspace(ctx, userId);
  const project = await projectApi.create({ title, workspaceId }, ctx);
  const dev = await loadDevBuildByProjectId(ctx, project.id);
  const bundle = await loadProjectBundleByBuildId(dev.id, ctx);
  const data = {
    ...bundle,
    build: {
      ...bundle.build,
      ...Object.fromEntries(FIELDS.map((f) => [f, build[f]])),
    },
  };
  try {
    await importPublishedProjectBundle({
      ctx,
      data: data as typeof bundle,
      ignoreVersionCheck: true,
      projectId: project.id,
    });
  } catch (error) {
    await projectApi.markAsDeleted(project.id, ctx).catch(() => undefined);
    console.error("[sapienic] seed import failed", error);
    return json(
      { error: "The editor refused the project data.", id: createId() },
      { status: 422 }
    );
  }
  return json(
    { project_id: project.id },
    { headers: { "cache-control": "no-store" } }
  );
};
