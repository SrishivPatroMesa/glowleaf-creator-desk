export const inr = (n: number | null | undefined) =>
  n == null ? "-" : "₹" + Math.round(n).toLocaleString("en-IN");

const fmtDate = (d: string | null) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "to be agreed";

export interface Ctx {
  invite_id: string; campaign: string; deliverables: string; post_deadline: string | null;
  creator_name: string; creator_email: string; offered_fee: number | null; manager_email: string;
}

const first = (n: string) => n.split(/\s+/)[0] || n;
const sig = "\n\nWarm regards,\nGlowleaf Partnerships\nGlowleaf Skincare, Mumbai";
const brief = (c: Ctx) =>
  `Campaign: ${c.campaign}\nWhat we'd need: ${c.deliverables}\nPost by: ${fmtDate(c.post_deadline)}`;

export function creatorEmail(kind: string, c: Ctx): { subject: string; body: string } {
  const id = `[${c.invite_id}]`;
  const hi = `Hi ${first(c.creator_name)},\n\n`;
  switch (kind) {
    case "invite":
      return {
        subject: `${id} Paid collaboration: ${c.campaign} × Glowleaf`,
        body: hi +
          `We love your content and would like you to be part of our ${c.campaign} campaign.\n\n${brief(c)}\nFee: ${inr(c.offered_fee)}\n\n` +
          `If this works for you, just reply "Yes" and we'll lock it in. If you have questions, reply to this email.` + sig,
      };
    case "reminder":
      return {
        subject: `${id} Reminder: ${c.campaign} collaboration`,
        body: hi + `Just following up on our invitation in case it got buried.\n\n${brief(c)}\nFee: ${inr(c.offered_fee)}\n\n` +
          `A quick "Yes" or "No" by reply is all we need.` + sig,
      };
    case "clarify":
      return {
        subject: `${id} Quick check on your reply`,
        body: hi + `Thanks for getting back to us! We want to make sure we understood you correctly.\n\n${brief(c)}\nFee: ${inr(c.offered_fee)}\n\n` +
          `Could you reply with a clear "Yes" to go ahead at this fee, or "No" if it doesn't work for you this time?` + sig,
      };
    case "counter":
      return {
        subject: `${id} Our best offer for ${c.campaign}`,
        body: hi + `Thank you for sharing your rate. The most we're able to offer for this campaign is ${inr(c.offered_fee)}, and this is our final number.\n\n${brief(c)}\n\n` +
          `If that works, reply "Yes" and we'll confirm right away.` + sig,
      };
    case "agree":
      return {
        subject: `${id} ${inr(c.offered_fee)} works for us. Please confirm`,
        body: hi + `Good news: we can do ${inr(c.offered_fee)} for this collaboration.\n\n${brief(c)}\n\n` +
          `Please reply "Yes" to confirm and we'll lock it in.` + sig,
      };
    case "confirm":
      return {
        subject: `${id} Confirmed: ${c.campaign} at ${inr(c.offered_fee)}`,
        body: hi + `Wonderful, you're confirmed!\n\n${brief(c)}\nAgreed fee: ${inr(c.offered_fee)}\n\n` +
          `Our brand manager will be in touch with the product and posting details.` + sig,
      };
    case "decline":
      return {
        subject: `${id} Thank you, ${c.campaign}`,
        body: hi + `Thank you for considering this. Unfortunately we can't go above ${inr(c.offered_fee)} for this campaign, so we'll have to pass this time. ` +
          `We'd love to work together on a future campaign.` + sig,
      };
    case "holding":
      return {
        subject: `${id} Checking with our team`,
        body: hi + `Thanks for your reply. Part of what you've asked for needs a decision from our brand manager, so I've passed it to her. ` +
          `She'll get back to you directly on this thread.` + sig,
      };
  }
  throw new Error(`Unknown creator email kind ${kind}`);
}

export function escalationEmail(c: Ctx, reason: string, reply: string, askedFee: number | null, standard: number, max: number, appUrl: string) {
  return {
    subject: `ESCALATION [${c.invite_id}]`,
    body:
      `Invitation: ${c.invite_id} (${c.campaign})\nCreator: ${c.creator_name} (${c.creator_email})\n\n${c.creator_name} replied to the ${c.campaign} invitation with something the brief doesn't cover.\n\n` +
      `Why this needs you: ${reason}\n` +
      `Fee on the table: ${inr(c.offered_fee)} (standard ${inr(standard)}, approved max ${inr(max)})\n` +
      (askedFee ? `Fee they mentioned: ${inr(askedFee)}\n` : "") +
      `\nTheir reply:\n----\n${reply.trim().slice(0, 3000)}\n----\n\n` +
      `The system has NOT agreed to or refused these terms. The creator was told you'll get back to them. ` +
      `Nothing more will be sent to them automatically.\n\nOpen in dashboard: ${appUrl}`,
  };
}

export function summaryEmail(rows: { invite_id: string; outcome: string; agreed_fee: number | null }[]) {
  const lines = [...rows]
    .sort((a, b) => a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true }))
    .map((r) => `${r.invite_id} | ${r.outcome} | ${r.outcome === "CONFIRMED" && r.agreed_fee != null ? r.agreed_fee : "-"}`);
  return { subject: "Creator outreach summary", body: lines.join("\n") };
}

export function validationEmail(filename: string, issues: { where: string; problem: string }[]) {
  return {
    subject: `Upload rejected: ${filename} (${issues.length} problem${issues.length === 1 ? "" : "s"})`,
    body:
      `The creator list "${filename}" could not be used, so NO emails were sent to any creator.\n\n` +
      `Please fix the following and upload again:\n\n` +
      issues.map((i, n) => `${n + 1}. ${i.where}: ${i.problem}`).join("\n"),
  };
}
