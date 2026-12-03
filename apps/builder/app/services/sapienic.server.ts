/**
 * Sapienic Studio ↔ Sapienic (see NOTICE.md and docs/sapienic-dev.md).
 *
 * Sapienic and this editor talk only over HTTP:
 *  - Sign-in: Sapienic gives a signed-in workspace a one-time code; /auth/sapienic redeems it with Sapienic
 *    (server to server) and opens that workspace's project, and nothing else.
 *  - Service API (/rest/sapienic/*): create a project from data, read a project's data. Every call carries the
 *    shared service secret and names the workspace (an opaque key from Sapienic); a workspace only ever reaches
 *    projects its own editor user owns.
 *
 * Each Sapienic workspace has one editor user, `<key>@workspaces.sapienic.invalid` (no personal details leave
 * Sapienic). Every person from that workspace signs in as it.
 */
import { timingSafeEqual } from "node:crypto";
import type { AppContext } from "@webstudio-is/trpc-interface/index.server";
import { createContext } from "~/shared/context.server";

const KEY = /^ws_[A-Za-z0-9_-]{16,64}$/;
const PROJECT_ID = /^[A-Za-z0-9_-]{8,64}$/;

export const sapienicConfig = () => {
  const secret = process.env.SAPIENIC_SERVICE_SECRET ?? "";
  const url = (process.env.SAPIENIC_URL ?? "").replace(/\/+$/, "");
  return {
    secret: secret.length >= 32 ? secret : null,
    url: /^https?:\/\/[^/]+$/.test(url) ? url : null,
  };
};

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const fail = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });

/** Service calls from Sapienic: the bearer secret, or a 401/503 response to throw. */
export const assertSapienicService = (request: Request) => {
  const { secret } = sapienicConfig();
  if (secret === null)
    throw fail(503, "The Sapienic bridge is not configured.");
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!same(token, secret)) throw fail(401, "Not authorized.");
};

export const workspaceKey = (v: unknown) => {
  if (typeof v !== "string" || !KEY.test(v))
    throw fail(400, "workspace_key is missing or malformed.");
  return v;
};
export const projectIdOf = (v: unknown) => {
  if (typeof v !== "string" || !PROJECT_ID.test(v))
    throw fail(400, "project id is malformed.");
  return v;
};

export const workspaceEmail = (key: string) =>
  `${key.toLowerCase()}@workspaces.sapienic.invalid`;

/** The workspace's editor user, created the first time. */
export const ensureWorkspaceUser = async (
  request: Request,
  key: string
): Promise<string> => {
  const ctx = await createContext(request);
  const email = workspaceEmail(key);
  const found = await ctx.postgrest.client
    .from("User")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return found.data.id;
  const { createOrLoginWithSapienic } = await import("~/shared/db/user.server");
  const user = await createOrLoginWithSapienic(ctx, email);
  return user.id;
};

/** An app context acting as the workspace's editor user (so the editor's own permission checks apply). */
export const contextAsUser = async (
  request: Request,
  userId: string
): Promise<AppContext> => {
  const ctx = await createContext(request);
  return {
    ...ctx,
    authorization: {
      type: "user",
      userId,
      sessionCreatedAt: Date.now(),
      isLoggedInToBuilder: async () => true,
    },
  } as AppContext;
};

/** The project, when the workspace's editor user owns it; otherwise a 404 (never says whose it is). */
export const assertOwnProject = async (
  ctx: AppContext,
  userId: string,
  projectId: string
) => {
  const p = await ctx.postgrest.client
    .from("Project")
    .select("id, title, userId, isDeleted")
    .eq("id", projectId)
    .maybeSingle();
  if (p.error) throw p.error;
  if (!p.data || p.data.isDeleted || p.data.userId !== userId)
    throw fail(404, "Project not found.");
  return p.data;
};

/** Redeem a sign-in code with Sapienic. Null when Sapienic says no (unknown, used or expired code). */
export const redeemCode = async (
  code: string
): Promise<{ workspace_key: string; project_id: string } | null> => {
  const { secret, url } = sapienicConfig();
  if (!secret || !url || !/^[A-Za-z0-9_-]{20,100}$/.test(code)) return null;
  const res = await fetch(`${url}/api/v1/site-editor/redeem`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ code }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as Record<string, unknown>;
  if (
    typeof body.workspace_key !== "string" ||
    !KEY.test(body.workspace_key) ||
    typeof body.project_id !== "string" ||
    !PROJECT_ID.test(body.project_id)
  )
    return null;
  return { workspace_key: body.workspace_key, project_id: body.project_id };
};
