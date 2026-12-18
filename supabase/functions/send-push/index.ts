import * as webpush from "jsr:@negrel/webpush";
import { createClient } from "npm:@supabase/supabase-js@2";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const webhookSecret = Deno.env.get("WEBHOOK_SECRET") ?? "";
  const incomingSecret = req.headers.get("x-webhook-secret") ?? "";
  if (!webhookSecret || !safeEqual(incomingSecret, webhookSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const vapidKeysRaw = Deno.env.get("VAPID_KEYS_JSON");
  const contactEmail = Deno.env.get("VAPID_CONTACT_EMAIL") ?? "mailto:admin@example.com";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!vapidKeysRaw || !supabaseUrl || !serviceKey) {
    return new Response("Missing server secrets", { status: 500 });
  }

  let body: {
    type?: string;
    table?: string;
    record?: Record<string, unknown>;
    old_record?: Record<string, unknown> | null;
  };
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const { type, table, record, old_record } = body;
  if (!record || !table) {
    return new Response(JSON.stringify({ skipped: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  let targetUserId: string | null = null;
  let title = "TaskPet";
  let message = "Hai un nuovo aggiornamento!";
  let url = "./#notifications";

  if (table === "nudges" && type === "INSERT") {
    targetUserId = String(record.receiver_id ?? "");
    title = "TaskPet — Nudge!";
    message = String(record.message ?? "Ti è arrivato un nudge!");
  } else if (table === "shared_tasks" && type === "INSERT") {
    targetUserId = String(record.receiver_id ?? "");
    title = "TaskPet — Nuova Task Proposta";
    message = `Nuova task in attesa: "${String(record.task_title ?? "")}"`;
    url = "./#today";
  } else if (table === "task_verifications" && type === "INSERT") {
    targetUserId = String(record.verifier_id ?? "");
    title = "TaskPet — Verifica Richiesta";
    message = `Verifica la task: "${String(record.task_title ?? "")}"`;
  } else if (
    table === "task_verifications" &&
    type === "UPDATE" &&
    old_record?.status === "pending" &&
    (record.status === "approved" || record.status === "rejected")
  ) {
    targetUserId = String(record.sender_id ?? "");
    title = record.status === "approved" ? "TaskPet — Task Approvata!" : "TaskPet — Prova Rifiutata";
    message =
      record.status === "approved"
        ? `La tua task "${String(record.task_title ?? "")}" è stata approvata!`
        : `La prova per "${String(record.task_title ?? "")}" è stata rifiutata.`;
  } else {
    return new Response(JSON.stringify({ skipped: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!targetUserId) {
    return new Response(JSON.stringify({ skipped: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", targetUserId);

  if (error || !subs || subs.length === 0) {
    return new Response(JSON.stringify({ sent: 0 }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const vapidKeys = await webpush.importVapidKeys(JSON.parse(vapidKeysRaw));
  const contact = contactEmail.startsWith("mailto:") ? contactEmail : `mailto:${contactEmail}`;
  const appServer = await webpush.ApplicationServer.new({
    contactInformation: contact,
    vapidKeys,
  });

  const payloadStr = JSON.stringify({ title, body: message, url });
  let sent = 0;

  for (const row of subs) {
    try {
      const subscriber = appServer.subscribe({
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      });
      await subscriber.pushTextMessage(payloadStr, {});
      sent++;
    } catch (err) {
      const e = err as { response?: { status?: number }; status?: number };
      const status = e?.response?.status ?? e?.status;
      if (status === 404 || status === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", row.id);
      }
    }
  }

  return new Response(JSON.stringify({ sent }), {
    headers: { "Content-Type": "application/json" },
  });
});
