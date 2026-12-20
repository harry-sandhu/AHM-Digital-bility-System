export const BILTY_TERMS_ACCEPTED_KEY = "biltyTermsAccepted";

/** One list, used by the "accept terms" page and by the printed last page of every bilty. */
export const TERMS_TITLE = "Terms & Conditions of Carriage";
export const TERMS_SUBTITLE = "Owner's Risk";

const DEFAULT_COMPANY_NAME = "AHM Transport Service";

/** `companyName` defaults to AHM's own name; a tenant passes their own
 *  (from `user.tenantLetterhead.companyName`) so these last two bullets
 *  read correctly on their printed bilties too. */
export function getTerms(companyName: string = DEFAULT_COMPANY_NAME): readonly string[] {
  return [
    "The Transporter takes absolutely no responsibility for delay or losses in transit due to accident, strikes or any other cause beyond its control, or due to breakdown of the vehicle en route, and the consequences thereof.",
    "The company will not be responsible for any contents packed in cases. It relies only on the owner's description enclosed with the L/R.",
    "The Transporter does not take responsibility for loss or damage in transit due to accident, theft, burglary, riots and their consequences, as the goods are booked entirely at Owner's Risk.",
    "The transport operator shall have the right to dispose of perishables lying undelivered 48 hours after arrival, without any notice.",
    "The Transporter does not take any responsibility for leakage, shortage, breakage, soilage and damage by sun, rain, water, fire and accidents. The sender is responsible for proper packing; breakable goods are carried at Owner's Risk.",
    "The company will send the goods at the earliest possible, in one lot or in part lots, according to its convenience.",
    "The consignor shall be primarily liable to pay transport charges and all other charges, if any, at the head office of the transport operator or at any other agreed place.",
    "Only freight brokers.",
    "The goods will be delivered to the consignee against payment of all charges to the Transporter or driver.",
    "If there is any claim on account of the goods receipt, it must be lodged within fifteen days, failing which it will be considered null and void.",
    "The consignor is responsible for all consequences of any incorrect or false declaration.",
    "All disputes shall be settled at Rampur jurisdiction only and not at any other place. Any party raising a claim or dispute must come to Rampur for it.",
    "All expenses such as loading, unloading, union and octroi will have to be borne by the party.",
    "Once delivery is given and the goods are received in order as specified against the receipt, no claim will be entertained after that.",
    "GST and all other government taxes are payable by the party.",
    `Where a party only obtains a bilty from ${companyName}, without booking the carriage with us, we only issue the bilty, allot its number and submit the details exactly as the party has filled them in, including its GST details. The party is solely responsible for the information filled in. We are not responsible for what goods are being carried, their contents, value or condition.`,
    `${companyName} is not responsible for any error, omission or inaccuracy in the information filled in a bilty. The party must check every detail, including details read automatically from an invoice or bill, before saving and printing.`,
  ];
}

/** AHM's own fixed list — kept for any existing caller that doesn't yet
 *  have a `companyName` to pass. Prefer `getTerms(companyName)`. */
export const TERMS: readonly string[] = getTerms();
