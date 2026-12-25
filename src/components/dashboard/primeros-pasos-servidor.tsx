import { createAdminClient } from "@/lib/supabase/admin";
import { fechaLarga } from "@/lib/fidelidad/etapas";
import { cargarAvance, pasosDe, type CuentaNavidad } from "@/lib/fidelidad/primeros-pasos";
import { VIDEO_PRIMEROS_PASOS } from "@/lib/fidelidad/ruta-navidad";
import { idYoutube, miniaturaYoutube, urlReproductor } from "@/lib/tutoriales/video";
import { PrimerosPasos, type VideoDeInicio } from "@/components/dashboard/primeros-pasos";

/** Lee el avance de la cuenta y pinta la tarjeta. `cuenta` ya viene validada por `cuentasDeNavidad`. */
export async function PrimerosPasosNavidad({ cuenta }: { cuenta: CuentaNavidad }) {
  const admin = createAdminClient();
  const [avance, { data: tutorial }, { data: soporte }] = await Promise.all([
    cargarAvance(admin, cuenta.id, cuenta.creada),
    admin.from("tutoriales").select("titulo, duracion, url").eq("id", VIDEO_PRIMEROS_PASOS).eq("activo", true).maybeSingle(),
    admin.from("platform_settings").select("value").eq("key", "support_whatsapp_number").maybeSingle(),
  ]);
  const yt = tutorial ? idYoutube(tutorial.url) : null;
  const video: VideoDeInicio | null = tutorial
    ? {
        titulo: tutorial.titulo,
        duracion: tutorial.duracion,
        url: tutorial.url,
        reproductor: urlReproductor(tutorial.url),
        miniatura: yt ? miniaturaYoutube(yt) : null,
      }
    : null;
  const numero = (soporte?.value ?? "").replace(/\D/g, "");
  const texto = `Hola Juanes, tengo el mes de regalo de Navidad (${cuenta.nombre.trim()}) y quiero ayuda para empezar.`;
  return (
    <PrimerosPasos
      pasos={pasosDe(avance, cuenta.videoVisto)}
      video={video}
      ayuda={numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null}
      fin={fechaLarga(cuenta.vencimiento)}
    />
  );
}
