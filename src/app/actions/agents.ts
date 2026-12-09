"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { esSoporteDelEquipo, getWorkspaceRole } from "@/lib/workspace";
import { requireWorkspace } from "@/lib/auth/with-workspace";
import { limiteDeAgentes } from "@/lib/agentes/limite-agentes";
import { quitarAsesorDeAutomatizaciones } from "@/lib/automations/quitar-asesor";

async function requireOwnerOrAdmin() {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error } as const;
  const { supabase, workspaceId } = ctx;

  const role = await getWorkspaceRole(supabase, workspaceId);
  if (role !== "owner" && role !== "admin") {
    return { error: "No tienes permiso para gestionar agentes." } as const;
  }
  // El equipo de soporte (0195) no crea ni borra usuarios del cliente.
  if (await esSoporteDelEquipo(supabase)) {
    return { error: "En modo soporte no puedes crear ni eliminar usuarios del cliente." } as const;
  }

  return { supabase, workspaceId } as const;
}

export async function createAgentProfile(_prevState: unknown, formData: FormData) {
  const guard = await requireOwnerOrAdmin();
  if ("error" in guard) return guard;
  const { supabase, workspaceId } = guard;

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!name) return { error: "El nombre es obligatorio." };
  if (!email) return { error: "El correo es obligatorio." };
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };

  // Plan + cupo extra concedido desde admin (lib/agentes/limite-agentes.ts).
  // null = ilimitado; 0 = ni el plan ni el extra incluyen agentes.
  const { total: maxAgents } = await limiteDeAgentes(supabase, workspaceId);
  if (maxAgents === 0) {
    return { error: "Tu plan actual no incluye agentes de respuesta. Mejora tu plan para agregarlos." };
  }

  if (maxAgents !== null) {
    const { count } = await supabase
      .from("workspace_members")
      .select("user_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("role", "agent");

    if ((count ?? 0) >= maxAgents) {
      return { error: `Ya tienes el máximo de ${maxAgents} agentes para tu plan.` };
    }
  }

  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });

  if (createError || !created.user) {
    return { error: createError?.message ?? "No se pudo crear el usuario." };
  }

  const { error: memberError } = await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: created.user.id,
    role: "agent",
  });

  if (memberError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: memberError.message };
  }

  revalidatePath("/dashboard/settings");
  return { success: true as const };
}

export async function deleteAgentProfile(userId: string) {
  const guard = await requireOwnerOrAdmin();
  if ("error" in guard) return guard;
  const { workspaceId } = guard;

  const admin = createAdminClient();

  // Free up any conversations assigned to this agent before removing them.
  await admin
    .from("conversations")
    .update({ assigned_agent_id: null })
    .eq("workspace_id", workspaceId)
    .eq("assigned_agent_id", userId);

  // Y sacarlo de los repartos de las automatizaciones, para que su porcentaje no
  // siga yendo a un usuario que ya no existe.
  await quitarAsesorDeAutomatizaciones(admin, workspaceId, userId);

  await admin
    .from("workspace_members")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("role", "agent");

  await admin.auth.admin.deleteUser(userId);

  revalidatePath("/dashboard/settings");
  return { success: true as const };
}

export async function assignConversationAgent(conversationId: string, agentId: string | null) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  // Chat de un cliente vendido (migracion 0158): queda del vendedor. Solo el
  // dueño o un administrador del espacio lo puede pasar a otra persona.
  const { data: actual } = await supabase
    .from("conversations")
    .select("vendedor_id, assigned_agent_id")
    .eq("id", conversationId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (actual?.vendedor_id && agentId !== actual.assigned_agent_id) {
    const role = await getWorkspaceRole(supabase, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return { error: "Este cliente ya lo vendió un vendedor: solo un administrador puede reasignar el chat." };
    }
  }

  const { error } = await supabase
    .from("conversations")
    .update({ assigned_agent_id: agentId })
    .eq("id", conversationId)
    .eq("workspace_id", workspaceId);

  if (error) return { error: error.message };
  revalidatePath("/dashboard/inbox");
  return { success: true as const };
}
