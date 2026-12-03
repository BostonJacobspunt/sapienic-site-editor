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
 * Accounts:
 *  - Each Sapienic workspace has one editor user, `<ws key>@workspaces.sapienic.invalid`. It owns the workspace's
 *    editor Workspace ("Website") and the project in it, and nobody signs in as it.
 *  - Each person gets their own editor user, `<person key>@people.sapienic.invalid`, named with their display name
 *    (no email leaves Sapienic). They reach the project as members of that Workspace: Sapienic says which relation
 *    (viewers or builders) at every sign-in, and removes people it no longer lists (members/sync).
 *  - Guests are people from another Sapienic workspace the business shared its site with. They sign in with their
 *    own Sapienic login and are members like everyone else.
 */
import { timingSafeEqual } from "node:crypto";
import { createId } from "@webstudio-is/sdk";
import type { AppContext } from "@webstudio-is/trpc-interface/index.server";
import { createContext } from "~/shared/context.server";

const KEY = /^ws_[A-Za-z0-9_-]{16,64}$/;
const PERSON = /^pp_[A-Za-z0-9_-]{16,64}$/;
export const RELATIONS = ["viewers", "builders"] as const;
export type Relation = (typeof RELATIONS)[number];
const isRelation = (v: unknown): v is Relation =>
  typeof v === "string" && (RELATIONS as readonly string[]).includes(v);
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

export type Handoff = {
  workspace_key: string;
  project_id: string;
  person_key: string;
  name: string;
  relation: Relation;
};

/** Redeem a sign-in code with Sapienic. Null when Sapienic says no (unknown, used or expired code). */
export const redeemCode = async (code: string): Promise<Handoff | null> => {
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
    !PROJECT_ID.test(body.project_id) ||
    typeof body.person_key !== "string" ||
    !PERSON.test(body.person_key) ||
    !isRelation(body.relation)
  )
    return null;
  return {
    workspace_key: body.workspace_key,
    project_id: body.project_id,
    person_key: body.person_key,
    name: displayName(body.name),
    relation: body.relation,
  };
};

// ── People and the workspace's editor Workspace ──────────────────────────────

export const personKey = (v: unknown) => {
  if (typeof v !== "string" || !PERSON.test(v))
    throw fail(400, "person_key is missing or malformed.");
  return v;
};
export const personEmail = (key: string) =>
  `${key.toLowerCase()}@people.sapienic.invalid`;
/** The person key of a signed-in editor user, or null for anyone else. */
export const personKeyOfEmail = (email: string | null | undefined) => {
  const m = /^(pp_[a-z0-9_-]{16,64})@people\.sapienic\.invalid$/.exec(
    email ?? ""
  );
  return m ? m[1] : null;
};
/** The workspace key of a project's owner, or null when it isn't a Sapienic workspace's project. */
export const workspaceKeyOfEmail = (email: string | null | undefined) => {
  const m = /^(ws_[a-z0-9_-]{16,64})@workspaces\.sapienic\.invalid$/.exec(
    email ?? ""
  );
  return m ? m[1] : null;
};
const displayName = (v: unknown) => {
  const s =
    typeof v === "string"
      ? v
          .replace(/[\u0000-\u001f\u007f<>]/g, "")
          .trim()
          .slice(0, 60)
      : "";
  return s || "Sapienic member";
};

/** The person's own editor user, created the first time; their name follows Sapienic's. */
export const ensurePersonUser = async (
  request: Request,
  key: string,
  name: string
): Promise<string> => {
  const ctx = await createContext(request);
  const { createOrLoginWithSapienic } = await import("~/shared/db/user.server");
  const user = await createOrLoginWithSapienic(ctx, personEmail(key), name);
  return user.id;
};

/**
 * What a Sapienic workspace's editor user is entitled to: members (its own people and its guests) may open its
 * projects. The editor's plan checks read this from a Product row, so it is granted the same way a plan is.
 */
const PRODUCT_ID = "sapienic-workspace";
const WORKSPACE_FEATURES = {
  maxWorkspaces: 2,
  seatsIncluded: 100_000,
  maxSeatsPerWorkspace: 0,
  maxProjectsAllowedPerUser: 5,
  maxAssetsPerProject: 500,
};
const grantWorkspacePlan = async (ctx: AppContext, ownerId: string) => {
  const db = ctx.postgrest.client;
  const product = await db.from("Product").upsert({
    id: PRODUCT_ID,
    name: "Sapienic workspace",
    meta: WORKSPACE_FEATURES,
    features: [],
    images: [],
  });
  if (product.error) throw product.error;
  const have = await db
    .from("TransactionLog")
    .select("eventId")
    .eq("eventId", `sapienic-${ownerId}`)
    .maybeSingle();
  if (have.error) throw have.error;
  if (have.data) return;
  const tx = await db.from("TransactionLog").insert({
    eventId: `sapienic-${ownerId}`,
    userId: ownerId,
    productId: PRODUCT_ID,
    eventData: {
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: { object: { status: "complete" } },
    },
  });
  if (tx.error) throw tx.error;
};

/** The workspace's editor Workspace ("Website"), owned by its editor user, created the first time. */
export const ensureEditorWorkspace = async (
  ctx: AppContext,
  ownerId: string
): Promise<string> => {
  await grantWorkspacePlan(ctx, ownerId);
  const db = ctx.postgrest.client;
  const found = await db
    .from("Workspace")
    .select("id")
    .eq("userId", ownerId)
    .eq("isDefault", false)
    .eq("isDeleted", false)
    .order("createdAt", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return found.data.id;
  const made = await db
    .from("Workspace")
    .insert({
      id: createId(),
      name: "Website",
      isDefault: false,
      userId: ownerId,
    })
    .select("id")
    .single();
  if (made.error) throw made.error;
  return made.data.id;
};

/** Moves an older project (made before per-person accounts) into the editor Workspace. */
export const ensureProjectInWorkspace = async (
  ctx: AppContext,
  projectId: string,
  workspaceId: string
) => {
  const r = await ctx.postgrest.client
    .from("Project")
    .update({ workspaceId })
    .eq("id", projectId)
    .neq("workspaceId", workspaceId);
  if (r.error) throw r.error;
  const r2 = await ctx.postgrest.client
    .from("Project")
    .update({ workspaceId })
    .eq("id", projectId)
    .is("workspaceId", null);
  if (r2.error) throw r2.error;
};

/** Adds or updates a person's membership (never administrators: only Sapienic manages the Workspace). */
export const setMember = async (
  ctx: AppContext,
  workspaceId: string,
  userId: string,
  relation: Relation
) => {
  const r = await ctx.postgrest.client
    .from("WorkspaceMember")
    .upsert(
      { workspaceId, userId, relation, removedAt: null },
      { onConflict: "workspaceId,userId" }
    );
  if (r.error) throw r.error;
};

/**
 * Sapienic's current list of people for a workspace: everyone listed is set to their relation; members it no longer
 * lists are removed at once (they lose the project on their next request).
 */
export const syncMembers = async (
  ctx: AppContext,
  workspaceId: string,
  people: Array<{ person_key: string; relation: Relation }>
) => {
  const db = ctx.postgrest.client;
  const wanted = new Map(people.map((p) => [personEmail(p.person_key), p]));
  const members = await db
    .from("WorkspaceMember")
    .select("userId, relation, removedAt")
    .eq("workspaceId", workspaceId);
  if (members.error) throw members.error;
  const ids = members.data.map((m) => m.userId);
  const users = ids.length
    ? await db.from("User").select("id, email").in("id", ids)
    : { data: [], error: null };
  if (users.error) throw users.error;
  const emailOf = new Map(users.data.map((u) => [u.id, u.email ?? ""]));
  let removed = 0;
  for (const m of members.data) {
    const want = wanted.get(emailOf.get(m.userId) ?? "");
    if (want === undefined) {
      if (m.removedAt === null) {
        const r = await db
          .from("WorkspaceMember")
          .update({ removedAt: new Date().toISOString() })
          .eq("workspaceId", workspaceId)
          .eq("userId", m.userId);
        if (r.error) throw r.error;
        removed++;
      }
    } else if (m.removedAt === null && m.relation !== want.relation) {
      await setMember(ctx, workspaceId, m.userId, want.relation);
    }
  }
  return { removed };
};

/** Sends a project's pages to Sapienic, which builds them and puts them through its own review. */
export const publishToSapienic = async (input: {
  workspace_key: string;
  person_key: string;
  project_id: string;
}): Promise<{ status: number; body: Record<string, unknown> }> => {
  const { secret, url } = sapienicConfig();
  if (!secret || !url)
    return { status: 503, body: { error: "Publishing isn't set up yet." } };
  const res = await fetch(`${url}/api/v1/site-editor/publish`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(60_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
};
