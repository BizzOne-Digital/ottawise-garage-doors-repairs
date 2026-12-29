import "server-only";
import type { Model } from "mongoose";
import { getSettings } from "./content";
import { sendConfirmation, sendNotification, type MailRow } from "./mailer";
import { rateLimit } from "./rateLimit";

const LINK_LIKE = /:\/\/|www\.|[^\s.]\.[a-z]{2,}/i;
/**
 * Anyone can type any address into a public form, so the confirmation must never carry
 * text a spammer could use: link-like values are dropped and the free-text message is not echoed.
 */
const safeForCustomer = (v: string) => !LINK_LIKE.test(v);

const receivedAt = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" }).format(new Date()) + " (Ottawa time)";

type RequestEmail = {
  /** e.g. "booking request": used in both emails. */
  label: string;
  customer: { name: string; email: string; phone: string; area: string; message?: string };
  /** Request details shown to both the business and the customer. */
  details: MailRow[];
  /** Extra sentence for the customer. */
  note?: string;
};

/**
 * Emails the business and sends the customer a confirmation, then records both results on the saved request.
 * Never throws: the request is already saved, so an email problem must not fail the submission.
 */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
export async function sendRequestEmails(model: Model<any>, id: unknown, r: RequestEmail) {
  const { customer: c } = r;
  try {
    const [emailStatus, confirmationStatus] = await Promise.all([
      sendNotification({
        subject: `New ${r.label}: ${c.name}`,
        replyTo: c.email,
        rows: [
          ["Name", c.name], ["Email", c.email], ["Phone", c.phone], ["Area", c.area],
          ...r.details,
          ["Message", c.message || "-"], ["Received", receivedAt()],
        ],
      }),
      confirmCustomer(r),
    ]);
    await model.updateOne({ _id: id }, { $set: { emailStatus, confirmationStatus } });
  } catch (e) {
    console.error("[request-emails]", (e as Error).message);
  }
}

async function confirmCustomer(r: RequestEmail) {
  const { customer: c } = r;
  try {
    // Limits how often one address can be emailed, whoever is submitting the form.
    if (!(await rateLimit(`confirm:${c.email.toLowerCase()}`, 3, 3600))) return "skipped" as const;
    const s = await getSettings();
    return await sendConfirmation({
      to: c.email,
      name: safeForCustomer(c.name) ? c.name : "",
      label: r.label,
      note: r.note,
      rows: ([...r.details, ["Area", c.area]] as MailRow[]).filter(([, v]) => v && safeForCustomer(v)),
      business: { name: s.businessName, phone: s.phoneDisplay, email: s.email, website: s.websiteUrl },
    });
  } catch (e) {
    console.error("[confirmation]", (e as Error).message);
    return "failed" as const;
  }
}
