import { NextResponse } from "next/server";

// La version de la compilacion que esta corriendo en el servidor. El navegador
// la compara con la suya para saber si quedo con una version vieja abierta.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { version: process.env.VERSION_APP ?? "" },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
