import { TIMEZONE } from "@/lib/constants";
import { BookingRequest } from "@/lib/models";
import { handlePublicSubmit } from "@/lib/publicSubmit";
import { sendRequestEmails } from "@/lib/requestEmails";
import { bookingSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handlePublicSubmit(req, "booking", bookingSchema, async (d) => {
    const doc = await BookingRequest.create({ ...d, timezone: TIMEZONE, status: "New" });
    await sendRequestEmails(BookingRequest, doc._id, {
      label: "booking request",
      customer: d,
      details: [["Service", d.service], ["Preferred date", d.preferredDate], ["Preferred time", d.timeWindow]],
      note: "Your appointment is not confirmed yet. We will contact you to confirm the date and time.",
    });
  });
}
