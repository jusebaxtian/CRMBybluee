import { NextRequest, NextResponse } from "next/server";
import { imagenCompatible } from "@/lib/whatsapp/imagen-compatible";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkspaceId } from "@/lib/workspace";
import { validateMediaMime, validateMediaSize, type MediaKind } from "@/lib/whatsapp/media-limits";
import { transcodeVideoToH264 } from "@/lib/whatsapp/video-transcode";
import { toPublicUrl } from "@/lib/supabase/config";
import { NO_WORKSPACE_ERROR } from "@/lib/auth/with-workspace";
import { nombreParaRuta } from "@/lib/storage/nombre-archivo";

const mediaKindByActionType: Record<string, MediaKind> = {
  send_image: "image",
  send_video: "video",
  send_audio: "audio",
  send_document: "document",
};

// Plain REST endpoint (not a Server Action) so the client can upload via
// XMLHttpRequest and get real upload progress — fetch/Server Actions don't
// expose progress events, XHR's upload.onprogress does.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  if (!workspaceId) {
    return NextResponse.json({ error: NO_WORKSPACE_ERROR }, { status: 401 });
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const actionType = String(formData.get("actionType") ?? "");
  if (!file || file.size === 0) {
    return NextResponse.json({ error: "Selecciona un archivo." }, { status: 400 });
  }

  const mediaKind = mediaKindByActionType[actionType];

  if (mediaKind === "video") {
    const mimeError = validateMediaMime("video", file.type);
    if (mimeError) return NextResponse.json({ error: mimeError }, { status: 400 });

    let transcoded: Buffer;
    try {
      const ext = file.name.split(".").pop() || "mp4";
      transcoded = await transcodeVideoToH264(Buffer.from(await file.arrayBuffer()), ext);
    } catch {
      return NextResponse.json(
        { error: "No se pudo procesar el video. Intenta con otro archivo." },
        { status: 500 }
      );
    }

    const sizeError = validateMediaSize("video", transcoded.length);
    if (sizeError) return NextResponse.json({ error: sizeError }, { status: 400 });

    const admin = createAdminClient();
    const filename = file.name.replace(/\.[^.]+$/, "") + ".mp4";
    const path = `${workspaceId}/automations/${Date.now()}-${nombreParaRuta(filename)}`;

    const { error } = await admin.storage
      .from("chat-media")
      .upload(path, transcoded, { contentType: "video/mp4" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const {
      data: { publicUrl: rawPublicUrl },
    } = admin.storage.from("chat-media").getPublicUrl(path);
    const publicUrl = toPublicUrl(rawPublicUrl);

    return NextResponse.json({ success: true, url: publicUrl, filename });
  }

  if (mediaKind) {
    const validationError = validateMediaMime(mediaKind, file.type) ?? validateMediaSize(mediaKind, file.size);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
  }

  let cuerpo: Buffer | File = file;
  let tipoArchivo = file.type;
  let nombreArchivo = file.name;
  if (mediaKind === "image") {
    try {
      const lista = await imagenCompatible(Buffer.from(await file.arrayBuffer()), file.name);
      cuerpo = lista.buffer;
      tipoArchivo = lista.mime;
      nombreArchivo = lista.nombre;
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }
  }

  const admin = createAdminClient();
  const path = `${workspaceId}/automations/${Date.now()}-${nombreParaRuta(nombreArchivo)}`;

  const { error } = await admin.storage
    .from("chat-media")
    .upload(path, cuerpo, { contentType: tipoArchivo });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const {
    data: { publicUrl: rawPublicUrl2 },
  } = admin.storage.from("chat-media").getPublicUrl(path);
  const publicUrl = toPublicUrl(rawPublicUrl2);

  return NextResponse.json({ success: true, url: publicUrl, filename: nombreArchivo });
}
