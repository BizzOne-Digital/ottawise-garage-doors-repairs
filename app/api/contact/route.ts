import { ContactEnquiry } from "@/lib/models";
import { handlePublicSubmit } from "@/lib/publicSubmit";
import { sendRequestEmails } from "@/lib/requestEmails";
import { contactSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handlePublicSubmit(req, "contact", contactSchema, async (d) => {
    const doc = await ContactEnquiry.create({ ...d, status: "New" });
    await sendRequestEmails(ContactEnquiry, doc._id, {
      label: "website enquiry",
      customer: d,
      details: [["Service", d.service]],
    });
  });
}
