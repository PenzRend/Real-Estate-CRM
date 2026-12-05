import "server-only";
import { randomBytes } from "node:crypto";
import type { CurrentUser } from "@/lib/auth";
import { buildReplyMime, encodeHeader, toBase64Url } from "@/lib/mail/compose";
import { gmailSend, MailAccessRevoked, MailSendNotAllowed } from "@/lib/mail/google";
import { imapSend } from "@/lib/mail/imap";
import { outlookSend } from "@/lib/mail/microsoft";
import { listMailboxes, mailboxWithToken } from "@/lib/mail/sync";
import { db } from "@/lib/supabase/db";
import { INVITE_DAYS } from "@/lib/team";

/** What happened to the invite email: sent from the inviter's mailbox, failed, or no mailbox that can send. */
export type InviteMail = { status: "sent"; from: string } | { status: "failed"; error: string } | { status: "none" };

/** The invite email's text; the same wording the "Küldés e-mailben" (mailto) button uses. */
export function inviteMessage(m: { email: string; link: string; inviter: string; workspace: string }) {
  return {
    subject: `Meghívó a(z) ${m.workspace} csapatába a Flavióban`,
    body: `Szia!\n\n${m.inviter} meghívott a(z) ${m.workspace} munkaterületre a Flavióban, ahol közösen kezeljük az ügyfeleket, ingatlanokat és feladatokat.\n\nCsatlakozás ezzel a linkkel (a ${m.email} címmel regisztrálj vagy jelentkezz be):\n${m.link}\n\nA link ${INVITE_DAYS} napig érvényes.`,
  };
}

/** "Name" <address>, with the name stripped of anything that could break the header. */
function fromHeader(name: string | null, address: string) {
  const clean = (name ?? "").replace(/["\\<>\r\n]/g, "").trim();
  if (!clean) return address;
  const encoded = encodeHeader(clean);
  return `${encoded.startsWith("=?") ? encoded : `"${encoded}"`} <${address}>`;
}

/**
 * Sends the invite from the inviter's own mailbox in this workspace (the first
 * active one with the send permission), only ever to the invited address.
 */
export async function sendInviteEmail(user: CurrentUser, to: string, link: string): Promise<InviteMail> {
  let sender;
  try {
    sender = (await listMailboxes(user)).find((m) => m.can_send && m.status === "active");
  } catch (error) {
    console.error("invite mail: mailboxes", error instanceof Error ? error.message : error);
    return { status: "none" };
  }
  if (!sender) return { status: "none" };

  let access;
  try {
    access = await mailboxWithToken(user, sender.id);
  } catch (error) {
    if (error instanceof MailAccessRevoked) return { status: "failed", error: "A postafiókod kapcsolata megszűnt. Kapcsold össze újra a Levelek oldalon." };
    console.error("invite mail: access", error instanceof Error ? error.message : error);
    return { status: "failed", error: "A postafiókod most nem érhető el." };
  }
  if (!access || !access.mailbox.can_send) return { status: "none" };

  const address = access.mailbox.email_address;
  const { subject, body } = inviteMessage({ email: to, link, inviter: user.fullName || user.email, workspace: user.organization.name });
  const from = fromHeader(user.fullName, address);
  try {
    if (access.mailbox.provider === "outlook") {
      await outlookSend(access.token, { to: [to], subject, body });
    } else if (access.mailbox.provider === "imap") {
      const settings = access.mailbox.server_settings;
      if (!settings) throw new Error("IMAP mailbox without server settings");
      const messageId = `<${randomBytes(16).toString("hex")}@${address.slice(address.lastIndexOf("@") + 1)}>`;
      const mime = buildReplyMime({ from, to: [to], subject, body, messageId, date: new Date() });
      await imapSend(settings, access.token, { from: address, to: [to], mime });
    } else {
      await gmailSend(access.token, toBase64Url(buildReplyMime({ from, to: [to], subject, body })), null);
    }
  } catch (error) {
    if (error instanceof MailSendNotAllowed) {
      const supabase = await db();
      await supabase.from("mailboxes").update({ can_send: false }).eq("id", access.mailbox.id);
      return { status: "failed", error: "A postafiókod nem engedélyezte a küldést. Engedélyezd újra a Levelek oldalon." };
    }
    if (error instanceof MailAccessRevoked) return { status: "failed", error: "A postafiókod kapcsolata megszűnt. Kapcsold össze újra a Levelek oldalon." };
    console.error(`invite mail: ${access.mailbox.provider} send`, error instanceof Error ? error.message : error);
    return { status: "failed", error: "Az e-mailt nem sikerült elküldeni." };
  }
  return { status: "sent", from: address };
}
