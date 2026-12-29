import { describeConfig, type DoorConfig } from "@/lib/doorCatalog";
import { DoorQuote } from "@/lib/models";
import { handlePublicSubmit } from "@/lib/publicSubmit";
import { sendRequestEmails } from "@/lib/requestEmails";
import { doorQuoteSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Saves the configurator request first (the lead is never lost), then emails the business and the customer.
 * An email failure is recorded on the record and shown in the admin, but does not fail the submission.
 */
export function POST(req: Request) {
  return handlePublicSubmit(req, "door-quote", doorQuoteSchema, async (d) => {
    const config = d.config as DoorConfig;
    const summary = describeConfig(config);
    const doc = await DoorQuote.create({ ...d, config, summary, doorSize: summary.size, service: "New Garage Door (Configurator)", status: "New" });
    await sendRequestEmails(DoorQuote, doc._id, {
      label: "garage door quote request",
      customer: d,
      details: [
        ["Door style", summary.style], ["Size", summary.size], ["Quantity", summary.quantity], ["Colour", summary.colour],
        ["Windows", summary.windows], ["Glass", summary.glass], ["Window frame", summary.frame],
      ],
    });
  });
}
