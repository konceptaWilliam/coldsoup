import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertThreadAccess } from "../thread-access";
import { postSystemMessage } from "@/lib/system-messages";
import {
  DOC_BUCKET,
  MAX_DOC_SIZE,
  buildDocPath,
  defaultDocName,
  docFileError,
  downloadName,
  extOf,
  isDocExt,
  isDocPathForThread,
  mimeForExt,
  normalizeDocName,
  originalMatchesPath,
  withDownloadParam,
  type ThreadDoc,
} from "@/lib/docs-policy";

type Admin = ReturnType<typeof createAdminClient>;

const DOC_COLUMNS =
  "id, thread_id, name, original_name, storage_path, mime_type, size_bytes, width, height, uploaded_by, created_at, profiles(id, display_name, avatar_url)";
const URL_TTL_S = 300;
const THUMB_TTL_S = 3600;

function internal(message: string): never {
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
}

// Doc + membership check on its thread. Missing doc and non-member both
// surface as NOT_FOUND (no existence leak).
async function loadDoc(admin: Admin, docId: string, userId: string): Promise<ThreadDoc> {
  const { data, error } = await admin.from("thread_docs").select(DOC_COLUMNS).eq("id", docId).maybeSingle();
  if (error) internal(error.message);
  if (!data) throw new TRPCError({ code: "NOT_FOUND" });
  const doc = data as unknown as ThreadDoc;
  await assertThreadAccess(admin, doc.thread_id, userId);
  return doc;
}

const threadInput = z.object({ threadId: z.string().uuid() });
const docInput = z.object({ docId: z.string().uuid() });
const dim = z.number().int().positive().max(100_000).optional();

export const docsRouter = router({
  list: protectedProcedure.input(threadInput).query(async ({ ctx, input }) => {
    const admin = createAdminClient();
    await assertThreadAccess(admin, input.threadId, ctx.profile.id);
    const { data, error } = await admin
      .from("thread_docs")
      .select(DOC_COLUMNS)
      .eq("thread_id", input.threadId)
      .order("created_at", { ascending: false });
    if (error) internal(error.message);
    return (data ?? []) as unknown as ThreadDoc[];
  }),

  get: protectedProcedure.input(docInput).query(async ({ ctx, input }) => {
    return loadDoc(createAdminClient(), input.docId, ctx.profile.id);
  }),

  // Signed view URLs for image docs, keyed by doc id. Panel-only (never the badge).
  thumbUrls: protectedProcedure.input(threadInput).query(async ({ ctx, input }) => {
    const admin = createAdminClient();
    await assertThreadAccess(admin, input.threadId, ctx.profile.id);
    const { data, error } = await admin
      .from("thread_docs")
      .select("id, storage_path")
      .eq("thread_id", input.threadId)
      .like("mime_type", "image/%");
    if (error) internal(error.message);
    const rows = data ?? [];
    if (rows.length === 0) return {} as Record<string, string>;
    const { data: signed, error: signError } = await admin.storage
      .from(DOC_BUCKET)
      .createSignedUrls(rows.map((r) => r.storage_path as string), THUMB_TTL_S);
    if (signError) internal(signError.message);
    const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    const out: Record<string, string> = {};
    for (const r of rows) {
      const url = byPath.get(r.storage_path as string);
      if (url) out[r.id as string] = url;
    }
    return out;
  }),

  createUpload: protectedProcedure
    .input(threadInput.extend({ fileName: z.string().min(1).max(255), size: z.number().int().nonnegative() }))
    .mutation(async ({ ctx, input }) => {
      const admin = createAdminClient();
      const thread = await assertThreadAccess(admin, input.threadId, ctx.profile.id);
      const invalid = docFileError({ name: input.fileName, size: input.size });
      if (invalid) throw new TRPCError({ code: "BAD_REQUEST", message: invalid });
      const ext = extOf(input.fileName);
      const path = buildDocPath(thread.id, crypto.randomUUID(), ext);
      const { data, error } = await admin.storage.from(DOC_BUCKET).createSignedUploadUrl(path);
      if (error || !data) internal(error?.message ?? "No signed upload URL");
      return { path, signedUrl: data.signedUrl, contentType: mimeForExt(ext) };
    }),

  finalize: protectedProcedure
    .input(
      threadInput.extend({
        path: z.string().max(200),
        originalName: z.string().min(1).max(255),
        width: dim,
        height: dim,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const admin = createAdminClient();
      const thread = await assertThreadAccess(admin, input.threadId, ctx.profile.id);
      if (!isDocPathForThread(input.path, thread.id)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid upload path" });
      }
      if (!isDocExt(extOf(input.originalName))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `${input.originalName}: file type not allowed in docs` });
      }

      if (!originalMatchesPath(input.originalName, input.path)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "File type mismatch" });
      }

      const bucket = admin.storage.from(DOC_BUCKET);
      const { data: info, error: infoError } = await bucket.info(input.path);
      if (infoError || !info) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload not found" });
      const size = Number(info.size ?? 0);
      if (size > MAX_DOC_SIZE) {
        await bucket.remove([input.path]);
        throw new TRPCError({ code: "BAD_REQUEST", message: `${input.originalName}: limit is 25 MB` });
      }

      const isImage = mimeForExt(extOf(input.path)).startsWith("image/");
      const { data, error } = await admin
        .from("thread_docs")
        .insert({
          thread_id: thread.id,
          name: defaultDocName(input.originalName),
          original_name: input.originalName,
          storage_path: input.path,
          mime_type: mimeForExt(extOf(input.path)),
          size_bytes: size,
          width: isImage ? (input.width ?? null) : null,
          height: isImage ? (input.height ?? null) : null,
          uploaded_by: ctx.profile.id,
        })
        .select(DOC_COLUMNS)
        .single();
      if (error) {
        if (error.code === "23505") {
          // Retried finalize: return the existing row, no second system message.
          const { data: existing } = await admin
            .from("thread_docs")
            .select(DOC_COLUMNS)
            .eq("storage_path", input.path)
            .eq("thread_id", thread.id)
            .maybeSingle();
          if (existing) return existing as unknown as ThreadDoc;
          throw new TRPCError({ code: "CONFLICT", message: "Already added" });
        }
        internal(error.message);
      }
      const doc = data as unknown as ThreadDoc;

      await postSystemMessage(admin, thread.id, {
        kind: "doc_added",
        actorName: (await ctx.getProfile()).display_name,
        docId: doc.id,
        docName: doc.name,
      });
      return doc;
    }),

  rename: protectedProcedure
    .input(docInput.extend({ name: z.string().max(500) }))
    .mutation(async ({ ctx, input }) => {
      const admin = createAdminClient();
      await loadDoc(admin, input.docId, ctx.profile.id);
      const name = normalizeDocName(input.name);
      if (!name) throw new TRPCError({ code: "BAD_REQUEST", message: "Name must be 1–200 characters" });
      const { error } = await admin.from("thread_docs").update({ name }).eq("id", input.docId);
      if (error) internal(error.message);
      return { id: input.docId, name };
    }),

  remove: protectedProcedure.input(docInput).mutation(async ({ ctx, input }) => {
    const admin = createAdminClient();
    const doc = await loadDoc(admin, input.docId, ctx.profile.id);
    const { data: deleted, error } = await admin.from("thread_docs").delete().eq("id", doc.id).select("id");
    if (error) internal(error.message);
    // A concurrent delete already won: don't double-post doc_removed.
    if (!deleted?.length) throw new TRPCError({ code: "NOT_FOUND" });
    // Best-effort: a leftover object is caught by the daily sweep.
    await admin.storage.from(DOC_BUCKET).remove([doc.storage_path]);
    await postSystemMessage(admin, doc.thread_id, {
      kind: "doc_removed",
      actorName: (await ctx.getProfile()).display_name,
      docName: doc.name,
    });
    return { id: doc.id };
  }),

  getUrl: protectedProcedure
    .input(docInput.extend({ mode: z.enum(["view", "download"]) }))
    .query(async ({ ctx, input }) => {
      const admin = createAdminClient();
      const doc = await loadDoc(admin, input.docId, ctx.profile.id);
      const { data, error } = await admin.storage.from(DOC_BUCKET).createSignedUrl(doc.storage_path, URL_TTL_S);
      if (error || !data) internal(error?.message ?? "No signed URL");
      return input.mode === "download"
        ? withDownloadParam(data.signedUrl, downloadName(doc.original_name, doc.storage_path))
        : data.signedUrl;
    }),
});
