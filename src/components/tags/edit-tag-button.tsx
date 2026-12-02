"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { updateTag } from "@/app/actions/tags";
import { ColorSwatchPicker } from "@/components/tags/color-swatch-picker";

export function EditTagButton({
  tagId,
  tagName,
  tagColor,
  excludesFollowups,
  marksPurchase = false,
  valorCompraCents = null,
}: {
  tagId: string;
  tagName: string;
  tagColor: string;
  excludesFollowups: boolean;
  marksPurchase?: boolean;
  /** Valor de la venta que se reporta a Meta (0197). */
  valorCompraCents?: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(tagName);
  const [color, setColor] = useState(tagColor);
  const [excludes, setExcludes] = useState(excludesFollowups);
  const [marksPurchaseState, setMarksPurchaseState] = useState(marksPurchase);
  const [valor, setValor] = useState(valorCompraCents ? String(valorCompraCents / 100) : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openEditor() {
    setName(tagName);
    setColor(tagColor);
    setExcludes(excludesFollowups);
    setMarksPurchaseState(marksPurchase);
    setValor(valorCompraCents ? String(valorCompraCents / 100) : "");
    setError(null);
    setOpen(true);
  }

  async function handleSave() {
    setPending(true);
    setError(null);
    const result = await updateTag(tagId, {
      name,
      color,
      excludesFollowups: excludes,
      marksPurchase: marksPurchaseState,
      valorCompra: valor.trim() ? Number(valor.replace(/[^\d]/g, "")) : null,
    });
    setPending(false);
    if (result?.error) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={openEditor}
        className="text-muted hover:text-foreground"
        title="Editar etiqueta"
      >
        <Pencil size={14} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-[13px] border border-border bg-surface p-4 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <label className="mb-1 block text-xs font-medium text-muted">Nombre</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mb-3 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-primary"
            />
            <label className="mb-1 block text-xs font-medium text-muted">Color</label>
            <div className="mb-3">
              <ColorSwatchPicker name="editColor" value={color} onChange={setColor} />
            </div>
            <label className="mb-3 flex items-start gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={excludes}
                onChange={(e) => setExcludes(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              Excluir de automatizaciones, IA y seguimientos (ej: &quot;Ya compró&quot;, &quot;No interesados&quot;)
            </label>
            <label className="mb-3 flex items-start gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={marksPurchaseState}
                onChange={(e) => setMarksPurchaseState(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              Reportar compra a Meta Ads (Conversions API) al usar esta etiqueta
            </label>
            {marksPurchaseState && (
              <label className="mb-3 block text-xs text-muted">
                Valor de la venta que se reporta a Meta (COP)
                <input
                  id={`valor-compra-${tagId}`}
                  inputMode="numeric"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="Ej: 120000"
                  className="mt-1 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                />
                <span className="mt-1 block text-[11px]">Con el valor, Meta puede optimizar por ventas de más valor y calcular el retorno de tus anuncios.</span>
              </label>
            )}
            {error && <p className="mb-2 text-xs text-red-400">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-1.5 text-xs text-muted hover:text-foreground"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={pending || !name.trim()}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-hover disabled:opacity-50"
              >
                {pending ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
