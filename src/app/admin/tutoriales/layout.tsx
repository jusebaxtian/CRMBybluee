import { PestanasCapacitaciones } from "@/components/admin/pestanas-capacitaciones";

export default function CapacitacionesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PestanasCapacitaciones />
      {children}
    </>
  );
}
