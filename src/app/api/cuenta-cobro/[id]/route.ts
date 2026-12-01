import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/admin";
import { cargarDatosDeSoporte } from "@/lib/soporte/datos";
import { cobradorDelServidor, generarCuentaDeCobro, numeroDeCuentaDeCobro } from "@/lib/soporte/cuenta-cobro";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Cuenta de cobro de un pago aprobado (formato del modelo de Sebastian, 1 dic
 * 2026). Solo el administrador de la plataforma: la descarga desde la ficha del
 * cliente en el Admin. El cliente sigue teniendo su "soporte" en Facturacion.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Pago no encontrado." }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  if (!(await isPlatformAdmin(supabase))) return NextResponse.json({ error: "No autorizado." }, { status: 403 });

  const soporte = await cargarDatosDeSoporte(supabase, id);
  if (!soporte) return NextResponse.json({ error: "No hay cuenta de cobro para este pago." }, { status: 404 });

  // Datos de quien cobra y su firma: configuracion privada del servidor, no el repositorio.
  const cobrador = cobradorDelServidor();
  if (!cobrador) {
    return NextResponse.json({ error: "Faltan los datos de quien cobra en la configuración del servidor (CUENTA_COBRO_*)." }, { status: 500 });
  }
  let firmaPng: Uint8Array | null = null;
  if (process.env.CUENTA_COBRO_FIRMA_ARCHIVO) {
    try {
      firmaPng = await readFile(process.env.CUENTA_COBRO_FIRMA_ARCHIVO);
    } catch {
      console.error("cuenta de cobro: no se pudo leer el archivo de la firma");
    }
  }

  let logoPng: Uint8Array | null = null;
  try {
    logoPng = await readFile(path.join(process.cwd(), "public", "marca", "logo-cara-192.png"));
  } catch {
    // Sin logo el encabezado va solo con el nombre.
  }

  const { pago, cliente } = soporte.datos;
  const numero = numeroDeCuentaDeCobro(pago.fechaPago, pago.numero);
  const pdf = await generarCuentaDeCobro({
    numero,
    fecha: pago.fechaPago,
    montoCentavos: pago.montoCentavos,
    moneda: pago.moneda,
    cliente: {
      nombre: cliente.nombre,
      documentoTipo: cliente.documentoTipo,
      documentoNumero: cliente.documentoNumero,
      direccion: cliente.direccion,
    },
    cobrador,
    logoPng,
    firmaPng,
  });
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="cuenta-de-cobro-${numero}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
