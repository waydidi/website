import { z } from "zod";
import { assignTagToContact, createCrmTag, listCrmTags } from "@/lib/modules/crm/tags";
import { apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1 } from "@/lib/modules/shared/api";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    name: z.string().trim().min(1).max(60),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  }).strict(),
  z.object({
    action: z.literal("assign"),
    contactId: z.string().trim().min(1).max(80),
    tagId: z.string().trim().min(1).max(80),
  }).strict(),
]);

export async function GET(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  return apiOk({ items: await listCrmTags() }, { request });
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, postSchema);
  if (!parsed.ok) return parsed.response;
  if (parsed.data.action === "create") {
    const tag = await createCrmTag(parsed.data.name, parsed.data.color);
    return apiOk({ tag }, { request, status: 201 });
  }
  await assignTagToContact(parsed.data.contactId, parsed.data.tagId);
  return apiOk({ assigned: true }, { request });
}
