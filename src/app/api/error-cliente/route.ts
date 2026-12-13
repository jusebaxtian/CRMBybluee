import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Registro de pantallas "Algo no cargó" (13 dic 2026). Esos errores pasan en el
// navegador y el servidor no se enteraba: el cliente veia la pantalla caida y
// en los registros todo salia 200. Ahora queda una linea en el log de pm2 con
// el mensaje, la ruta y quien lo vio, para poder encontrar la causa.
export const dynamic = "force-dynamic";

const corto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    let usuario = "anonimo";
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      if (data.user) usuario = data.user.id;
    } catch {
      // Sin sesion igual se registra.
    }
    console.error("error en el navegador:", {
      usuario,
      ruta: corto(body.ruta, 300),
      tipo: corto(body.tipo, 20),
      mensaje: corto(body.mensaje, 500),
      pila: corto(body.pila, 1500),
      navegador: corto(req.headers.get("user-agent"), 200),
    });
  } catch {
    // Un cuerpo invalido no debe dar error.
  }
  return new NextResponse(null, { status: 204 });
}
