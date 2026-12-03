/**
 * POST /rest/sapienic/members — Sapienic's current list of the people who may open a workspace's project
 * (services/sapienic.server.ts). Body: { workspace_key, people: [{ person_key, relation }] }. Anyone not listed
 * loses the project at once; a relation that changed is updated. Nobody is added here: people join when they sign in.
 */
import { json, type ActionFunctionArgs } from "@remix-run/server-runtime";
import {
  RELATIONS,
  type Relation,
  assertSapienicService,
  contextAsUser,
  ensureEditorWorkspace,
  ensureWorkspaceUser,
  personKey,
  syncMembers,
  workspaceKey,
} from "~/services/sapienic.server";

const MAX_PEOPLE = 2000;

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") throw new Response(null, { status: 405 });
  assertSapienicService(request);
  const text = await request.text();
  if (text.length > 512 * 1024) throw new Response(null, { status: 413 });
  const body = JSON.parse(text) as Record<string, unknown>;
  const key = workspaceKey(body.workspace_key);
  if (!Array.isArray(body.people) || body.people.length > MAX_PEOPLE) {
    return json({ error: "people must be a list." }, { status: 400 });
  }
  const people = body.people.map((p) => {
    const x = (p ?? {}) as Record<string, unknown>;
    if (!(RELATIONS as readonly unknown[]).includes(x.relation)) {
      throw json({ error: "relation is not allowed." }, { status: 400 });
    }
    return {
      person_key: personKey(x.person_key),
      relation: x.relation as Relation,
    };
  });
  const ownerId = await ensureWorkspaceUser(request, key);
  const ctx = await contextAsUser(request, ownerId);
  const workspaceId = await ensureEditorWorkspace(ctx, ownerId);
  const out = await syncMembers(ctx, workspaceId, people);
  return json(out, { headers: { "cache-control": "no-store" } });
};
