-- Videos de la ventana de bienvenida (10 dic 2026).
--
-- La ventana que sale al primer ingreso mostraba los 3 primeros tutoriales
-- activos por "orden", sin poder elegirlos, e incluia lecciones de cursos de
-- pago que el cliente nuevo no puede ver. Ahora el administrador marca cuales
-- salen (maximo 3, solo capacitaciones incluidas). Si no hay ninguno marcado,
-- se muestran los 3 primeros incluidos por "orden".
alter table public.tutoriales
  add column if not exists en_bienvenida boolean not null default false;
