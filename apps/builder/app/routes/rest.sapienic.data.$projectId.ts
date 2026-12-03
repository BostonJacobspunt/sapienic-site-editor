/**
 * GET /rest/sapienic/data/:projectId?workspace_key=… — a workspace's project data, for Sapienic's own renderer
 * (services/sapienic.server.ts). Only the workspace that owns the project gets it.
 */
import { json, type LoaderFunctionArgs } from "@remix-run/server-runtime";
import { loadBuilderDataByProjectId } from "~/services/build-router.server";
import {
  assertOwnProject,
  assertSapienicService,
  contextAsUser,
  ensureWorkspaceUser,
  projectIdOf,
  workspaceKey,
} from "~/services/sapienic.server";

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
  assertSapienicService(request);
  const key = workspaceKey(
    new URL(request.url).searchParams.get("workspace_key")
  );
  const projectId = projectIdOf(params.projectId);
  const userId = await ensureWorkspaceUser(request, key);
  const ctx = await contextAsUser(request, userId);
  const project = await assertOwnProject(ctx, userId, projectId);
  const data = await loadBuilderDataByProjectId(projectId, ctx);
  const list = <T>(v: unknown): T[] =>
    v instanceof Map ? [...v.values()] : Array.isArray(v) ? v : [];
  const origin = new URL(request.url).origin;
  return json(
    {
      v: 1,
      project: { id: project.id, title: project.title },
      pages: data.pages,
      instances: list(data.instances),
      props: list(data.props),
      styles: list(data.styles),
      styleSources: list(data.styleSources),
      styleSourceSelections: list(data.styleSourceSelections),
      breakpoints: list(data.breakpoints),
      assets: list<Record<string, unknown>>(
        (data as { assets?: unknown }).assets
      ).map((a) => ({
        id: a.id,
        type: a.type,
        name: a.name,
        format: a.format,
        size: a.size,
        url: `${origin}/cgi/asset/${encodeURIComponent(String(a.name))}`,
      })),
    },
    { headers: { "cache-control": "no-store" } }
  );
};
