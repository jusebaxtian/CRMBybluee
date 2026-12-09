"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PESTANAS = [
  { href: "/admin/tutoriales", etiqueta: "Cursos y videos" },
  { href: "/admin/tutoriales/onboarding", etiqueta: "Onboarding" },
];

/** Submenú de Capacitaciones en el panel admin. */
export function PestanasCapacitaciones() {
  const ruta = usePathname();
  return (
    <div className="mb-6 flex gap-1 border-b border-border">
      {PESTANAS.map(({ href, etiqueta }) => {
        const activa = ruta === href;
        return (
          <Link
            key={href}
            href={href}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              activa ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {etiqueta}
          </Link>
        );
      })}
    </div>
  );
}
