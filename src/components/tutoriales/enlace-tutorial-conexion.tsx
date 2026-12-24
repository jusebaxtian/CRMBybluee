import Link from "next/link";
import { PlayCircle } from "lucide-react";
import type { TutorialDeConexion } from "@/lib/tutoriales/conexion";

/** Enlace al video de "como conectar tu numero", junto al boton de conectar (0213). */
export function EnlaceTutorialConexion({
  tutorial,
  className = "",
  texto = "¿Primera vez? Mira cómo conectar tu número",
}: {
  tutorial: TutorialDeConexion | null;
  className?: string;
  texto?: string;
}) {
  if (!tutorial) return null;
  return (
    <Link
      href={`/dashboard/tutoriales?ver=${tutorial.id}`}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[rgba(27,168,74,0.35)] bg-[rgba(27,168,74,0.08)] px-3 py-1.5 font-dash-ui text-[11.5px] font-semibold text-dash-green-text transition-colors hover:bg-[rgba(27,168,74,0.16)] ${className}`}
    >
      <PlayCircle size={14} aria-hidden />
      {texto}
      {tutorial.duracion ? ` (${tutorial.duracion})` : ""}
    </Link>
  );
}
