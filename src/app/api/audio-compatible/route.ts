import { NextResponse, type NextRequest } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SUPABASE_URL, SUPABASE_SERVER_URL, toPublicUrl } from "@/lib/supabase/config";

const execFileAsync = promisify(execFile);
const PREFIJO_PUBLICO = `${SUPABASE_URL}/storage/v1/object/public/chat-media/`;
const CARPETA = "audio-compatible";
// La copia no cambia: el telefono recuerda donde esta y no vuelve a preguntar.
const RECORDAR = { status: 302, headers: { "Cache-Control": "private, max-age=86400" } };

// Si dos personas abren el mismo audio a la vez, se convierte una sola vez.
const enCurso = new Map<string, Promise<string | null>>();

/**
 * Notas de voz para iPhone (y Safari en Mac).
 *
 * WhatsApp manda las notas de voz en OGG/Opus. Safari no lo reproduce, o lo
 * reproduce a medias: el boton queda en pausa con 0:00 y a veces arranca
 * tarde. Esta ruta convierte el audio a M4A (AAC), que Apple reproduce
 * siempre, lo guarda en storage la primera vez y redirige a esa copia; las
 * siguientes veces solo redirige. El reproductor la usa unicamente cuando el
 * navegador no dice que reproduce OGG/Opus con seguridad.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("src") ?? "";
  if (!url.startsWith(PREFIJO_PUBLICO) || url.includes("..")) {
    return NextResponse.json({ error: "URL no permitida." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const clave = crypto.createHash("sha256").update(url).digest("hex").slice(0, 40);
  const ruta = `${CARPETA}/${clave}.m4a`;
  const admin = createAdminClient();
  const publica = toPublicUrl(admin.storage.from("chat-media").getPublicUrl(ruta).data.publicUrl);

  // Ya convertido antes.
  const yaEsta = await fetch(publica.replace(SUPABASE_URL, SUPABASE_SERVER_URL), { method: "HEAD" }).catch(() => null);
  if (yaEsta?.ok) return NextResponse.redirect(publica, RECORDAR);

  let trabajo = enCurso.get(clave);
  if (!trabajo) {
    trabajo = convertir(admin, url, ruta).finally(() => enCurso.delete(clave));
    enCurso.set(clave, trabajo);
  }
  const error = await trabajo;
  // Si no se pudo convertir, se entrega el original: mejor eso que nada.
  if (error) {
    console.error("audio compatible: no se pudo convertir", { url, error });
    return NextResponse.redirect(url, 302);
  }
  return NextResponse.redirect(publica, RECORDAR);
}

async function convertir(admin: ReturnType<typeof createAdminClient>, url: string, ruta: string): Promise<string | null> {
  const id = crypto.randomUUID();
  const entrada = path.join(tmpdir(), `${id}-in.ogg`);
  const salida = path.join(tmpdir(), `${id}-out.m4a`);
  try {
    const origen = await fetch(url.replace(SUPABASE_URL, SUPABASE_SERVER_URL));
    if (!origen.ok) return `origen ${origen.status}`;
    const bytes = Buffer.from(await origen.arrayBuffer());
    if (bytes.length > 25 * 1024 * 1024) return "archivo demasiado grande";
    await writeFile(entrada, bytes);
    // Voz: mono y 64 kbps sobra. faststart pone el indice al inicio para que
    // Safari sepa la duracion y empiece a sonar sin bajar el archivo entero.
    await execFileAsync(
      "ffmpeg",
      ["-y", "-v", "error", "-i", entrada, "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", salida],
      { timeout: 60_000 }
    );
    const m4a = await readFile(salida);
    const { error } = await admin.storage
      .from("chat-media")
      .upload(ruta, m4a, { contentType: "audio/mp4", upsert: true, cacheControl: "31536000" });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  } finally {
    await unlink(entrada).catch(() => {});
    await unlink(salida).catch(() => {});
  }
}
