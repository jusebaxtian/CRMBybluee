import type { Metadata, Viewport } from "next";
import { horariosDeAsesoria } from "@/app/actions/asesorias";
import { CLASE_MARCA, ESTILO_MARCA } from "@/components/marketing/marca";
import { listaDePaises } from "@/lib/auth/telefono";
import { createAdminClient } from "@/lib/supabase/admin";
import { Reserva } from "./reserva";

export const dynamic = "force-dynamic";

const titulo = "Hablemos 30 minutos de tu negocio";
const descripcion =
  "Reserva tu espacio con Juanes, de Bybluee: 16, 17 y 18 de diciembre, de 7 a 11 a. m. Por videollamada y sin costo.";

export const metadata: Metadata = {
  title: `${titulo} · Bybluee`,
  description: descripcion,
  openGraph: {
    title: titulo,
    description: descripcion,
    images: ["https://crmbybluee.blue/icon-512.png"],
    locale: "es_CO",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#04140F" };

// Los paises de la comunidad, primero Colombia. No se listan los 240 del registro.
const PAISES = ["CO", "AR", "BO", "BR", "CL", "CR", "EC", "SV", "ES", "US", "GT", "HN", "MX", "NI", "PA", "PY", "PE", "PR", "DO", "UY", "VE"];

/** Sin enlaces a la pagina principal: esta direccion se comparte en la comunidad, donde no van precios. */
export default async function PaginaDeAsesorias() {
  const [r, { data: soporte }] = await Promise.all([
    horariosDeAsesoria(),
    createAdminClient().from("platform_settings").select("value").eq("key", "support_whatsapp_number").maybeSingle(),
  ]);
  const todos = listaDePaises();
  const paises = PAISES.flatMap((iso) =>
    todos.filter((p) => p.iso === iso).map((p) => ({ iso: p.iso as string, nombre: p.nombre, indicativo: p.indicativo }))
  );

  return (
    <main className={`${CLASE_MARCA} min-h-dvh bg-[#04140F] text-white`} style={ESTILO_MARCA}>
      <div className="mx-auto w-full max-w-[460px] px-5 pb-12 pt-6">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-cara-192.png" alt="" width={36} height={36} className="rounded-[11px]" />
          <span className="text-[15px] font-semibold">Bybluee</span>
        </div>
        <Reserva
          inicial={"horarios" in r ? r.horarios : []}
          errorInicial={"error" in r ? r.error : null}
          paises={paises}
          whatsapp={(soporte?.value as string | undefined)?.replace(/\D/g, "") || null}
        />
      </div>
    </main>
  );
}
