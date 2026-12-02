import type { Env } from "./types";
import { now, uid } from "./lib";

export type PaymentMethod = {
  id: string;
  kind: "deposit" | "withdraw";
  name: string;
  network: string;
  address: string | null;
  details: string | null;
  active: number;
  sort_order: number;
};

export async function listPaymentMethods(env: Env, kind?: "deposit" | "withdraw", activeOnly = true) {
  const where: string[] = [];
  const args: any[] = [];
  if (kind) {
    where.push("kind = ?");
    args.push(kind);
  }
  if (activeOnly) where.push("active = 1");
  const sql = `SELECT * FROM payment_methods ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY sort_order, name`;
  const rows = await env.DB.prepare(sql).bind(...args).all<PaymentMethod>();
  return rows.results || [];
}

export async function getPaymentMethod(env: Env, id: string) {
  return env.DB.prepare("SELECT * FROM payment_methods WHERE id = ?").bind(id).first<PaymentMethod>();
}

export async function createPaymentMethod(
  env: Env,
  input: { kind: string; name: string; network: string; address?: string; details?: string; active?: boolean; sort_order?: number },
) {
  const kind = input.kind === "withdraw" ? "withdraw" : "deposit";
  const name = String(input.name || "").trim();
  const network = String(input.network || "").trim();
  if (!name || !network) throw new Error("Name and network are required.");
  const id = uid("pm_");
  await env.DB.prepare(
    `INSERT INTO payment_methods (id,kind,name,network,address,details,active,sort_order,created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  )
    .bind(
      id,
      kind,
      name,
      network,
      String(input.address || "").trim(),
      String(input.details || "").trim(),
      input.active === false ? 0 : 1,
      Number(input.sort_order) || 0,
      now(),
    )
    .run();
  return id;
}

export async function updatePaymentMethod(
  env: Env,
  id: string,
  input: { kind?: string; name?: string; network?: string; address?: string; details?: string; active?: boolean; sort_order?: number },
) {
  const current = await getPaymentMethod(env, id);
  if (!current) throw new Error("Payment method not found.");
  await env.DB.prepare(
    `UPDATE payment_methods SET kind=?, name=?, network=?, address=?, details=?, active=?, sort_order=? WHERE id=?`,
  )
    .bind(
      input.kind === "withdraw" || input.kind === "deposit" ? input.kind : current.kind,
      input.name !== undefined ? String(input.name).trim() : current.name,
      input.network !== undefined ? String(input.network).trim() : current.network,
      input.address !== undefined ? String(input.address).trim() : current.address,
      input.details !== undefined ? String(input.details).trim() : current.details,
      input.active !== undefined ? (input.active ? 1 : 0) : current.active,
      input.sort_order !== undefined ? Number(input.sort_order) : current.sort_order,
      id,
    )
    .run();
}

export async function deletePaymentMethod(env: Env, id: string) {
  await env.DB.prepare("DELETE FROM payment_methods WHERE id = ?").bind(id).run();
}

export async function activeWithdrawNetworks(env: Env) {
  const rows = await listPaymentMethods(env, "withdraw", true);
  return rows.map((r) => r.network).filter(Boolean);
}
