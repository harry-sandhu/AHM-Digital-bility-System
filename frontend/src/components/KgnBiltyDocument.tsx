import type { BiltyFormState } from "../types/biltyForm";
import type { BiltyLetterhead } from "./BiltyDocument";

/**
 * Printed-only layout matching the "K.G.N. Transport Company" paper bilty
 * book a tenant supplied as their format (see Tenant.format = "kgn" on the
 * backend). Used only for the Original/Duplicate print output — the
 * on-screen data-entry form stays BiltyDocument's AHM layout for every
 * tenant, per the owner's explicit choice. Static-only (no `onChange`): this
 * component never gets edited directly, only rendered from already-typed
 * `formData`.
 */

const cell = "border border-black p-[0.4%] overflow-hidden";
const label = "block font-semibold text-[0.78em] leading-tight text-slate-700";
const value = "block min-h-[1.4em] whitespace-pre-wrap break-words text-[0.95em] leading-tight";

const fmt = (v: unknown) => (v === undefined || v === null ? "" : String(v));

const formatDate = (v: unknown) => {
  const raw = fmt(v);
  if (!raw) return "";
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleDateString("en-GB");
};

const parseAmount = (v: unknown) => {
  const n = Number(fmt(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const Radio: React.FC<{ checked: boolean; label: string }> = ({ checked, label: text }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[0.85em]">
    <span className="inline-block h-[0.9em] w-[0.9em] border border-black text-center leading-[0.8em]">
      {checked ? "X" : ""}
    </span>
    {text}
  </span>
);

type KgnBiltyDocumentProps = {
  formData: BiltyFormState;
  basisCopy?: boolean;
  letterhead?: BiltyLetterhead | null;
  documentRef?: React.Ref<HTMLDivElement>;
};

const KgnBiltyDocument: React.FC<KgnBiltyDocumentProps> = ({
  formData: f,
  basisCopy = false,
  letterhead,
  documentRef,
}) => {
  const head = letterhead ?? {
    companyName: "",
    address: "",
    phoneNumbers: "",
    gstin: "",
    pan: "",
    email: "",
    bankAccountNo: "",
    bankIfsc: "",
    bankBranch: "",
  };

  const total =
    parseAmount(f.freight) +
    parseAmount(f.surcharge) +
    parseAmount(f.gstCharges) +
    parseAmount(f.labour) +
    parseAmount(f.collectionCharges) +
    parseAmount(f.doorDelCharges) +
    parseAmount(f.stCharges) +
    parseAmount(f.otherCharges);

  return (
    <div
      ref={documentRef}
      className="relative mx-auto aspect-[297/210] w-full border-2 border-black bg-white p-[1%] text-black shadow-sm"
      style={{ fontSize: "clamp(7px, 1.05cqw, 15px)" }}
    >
      <div className="absolute right-[1.5%] top-[1%] flex flex-col items-end gap-[0.25em]">
        <div className="rounded-sm border border-black px-[0.5em] py-[0.1em] text-[0.8em] font-bold uppercase">
          {basisCopy ? "Duplicate" : "Original"}
        </div>
        <div className="text-[0.75em] font-semibold">
          SI No. <span className="underline">{f.consignmentNo}</span>
        </div>
      </div>

      {/* Header */}
      <div className="pr-[14%] text-right text-[0.78em] font-semibold underline">
        SUBJECT TO RAMPUR JURISDICTION ONLY
      </div>
      <div className="flex items-center justify-center gap-3 text-center">
        <div>
          <div className="text-[1.7em] font-extrabold leading-tight">{head.companyName}</div>
          <div className="text-[0.85em]">{head.address}</div>
          <div className="text-[0.85em] font-semibold">Mob. {head.phoneNumbers}</div>
          <div className="text-[0.8em]">
            PAN NO. {head.pan} &nbsp; GSTIN No.: {head.gstin}
          </div>
        </div>
      </div>

      {/* Row 1 */}
      <div className="mt-[0.3em] grid grid-cols-[1.3fr_1.1fr_1fr]">
        <div className={cell}>
          <div className="flex gap-3">
            <Radio checked={f.riskType === "Owner"} label="OWNER'S RISK" />
            <Radio checked={f.riskType === "Carrier"} label="CARRIER'S RISK" />
          </div>
          <div className="mt-[0.3em] text-[0.8em]">The Customer has stated that the consignment insured with</div>
          <div className="mt-[0.2em]">
            <span className={label}>M/S</span>
            <span className={value}>{f.insuranceCompany}</span>
          </div>
          <div className="mt-[0.2em] flex gap-4">
            <span>
              <span className={label}>No.</span> <span className="text-[0.9em]">{f.insurancePolicyNo}</span>
            </span>
            <span>
              <span className={label}>Dt.</span> <span className="text-[0.9em]">{formatDate(f.insuranceDate)}</span>
            </span>
          </div>
          <div className="mt-[0.2em]">
            <span className={label}>Not Insured</span> <span className="text-[0.9em]">{f.insuranceCertNo}</span>
          </div>
        </div>

        <div className={`${cell} text-[0.72em] leading-snug`}>
          Consignment booked subject to Conditions overleaf. In case of To-Pay Payment, no cash to be
          paid to the Driver, instead DD/Cheque to be handed over in favour of the Company. Carrier not
          responsible for Leakage &amp; Breakage. Consignor will be responsible for illegal goods, octroi
          &amp; false declaration.
        </div>

        <div className={cell}>
          <div className="grid grid-cols-[1fr_1fr]">
            <span className={label}>E-way bill No.</span>
            <span className={value}>{f.eWayBillNo}</span>
            <span className={label}>Invoice No.</span>
            <span className={value}>{f.invoiceNoDate}</span>
            <span className={label}>Date</span>
            <span className={value}>{formatDate(f.invoiceDate)}</span>
            <span className={label}>Invoice Value</span>
            <span className={value}>{f.invoiceValue}</span>
            <span className={label}>From :</span>
            <span className={value}>{f.from}</span>
            <span className={label}>To :</span>
            <span className={value}>{f.to}</span>
          </div>
          <div className="mt-[0.2em]">
            <span className={label}>Delivery Office Address :</span>
            <span className={value}>{f.deliveryAddress}</span>
          </div>
        </div>
      </div>

      {/* Row 2: Consignor / Consignee */}
      <div className={`mt-[0.2em] grid grid-cols-1 ${cell}`}>
        <div className="grid grid-cols-[1fr_auto]">
          <div>
            <span className={label}>Consignor</span>
            <span className={value}>{f.consignorAddress}</span>
          </div>
        </div>
        <div className="border-t border-black pt-[0.2em] text-center text-[0.85em]">
          GSTIN No. {f.consignorGstin}
        </div>
        <div className="border-t border-black pt-[0.2em]">
          <span className={label}>Consignee</span>
          <span className={value}>{f.consigneeAddress}</span>
        </div>
        <div className="border-t border-black pt-[0.2em] text-center text-[0.85em]">
          GSTIN No. {f.consigneeGstin}
        </div>
      </div>

      {/* Row 3: main table */}
      <div className="mt-[0.2em] grid grid-cols-[0.8fr_1fr_1.6fr_0.8fr_0.5fr_0.6fr_0.6fr_1.4fr]">
        <div className={cell}>
          <span className={label}>No. of Packages</span>
          <span className={value}>{f.packages}</span>
        </div>
        <div className={cell}>
          <span className={label}>Method of Packing</span>
          <span className={value}>{f.methodOfPacking}</span>
        </div>
        <div className={cell}>
          <span className={label}>Description (said to contain)</span>
          <span className={value}>{f.description}</span>
        </div>
        <div className={cell}>
          <span className={label}>Dimension L x W x H</span>
          <span className={value}>{f.dimensionLxWxH}</span>
        </div>
        <div className={cell}>
          <span className={label}>CFT</span>
          <span className={value}>{f.cft}</span>
        </div>
        <div className={cell}>
          <span className={label}>Weight Declared</span>
          <span className={value}>{f.declaredWeight}</span>
        </div>
        <div className={cell}>
          <span className={label}>Weight Charged</span>
          <span className={value}>{f.chargedWt}</span>
        </div>
        <div className={`${cell} grid grid-rows-[auto_repeat(9,1fr)]`}>
          <div className="grid grid-cols-2 border-b border-black text-center font-semibold text-[0.85em]">
            <span>Rate</span>
            <span>Freight Rs.</span>
          </div>
          {[
            ["Basic Rs.", f.freight],
            ["Surcharge", f.surcharge],
            ["GST", f.gstCharges],
            ["Hamali Charges", f.labour],
            ["Collection Charges", f.collectionCharges],
            ["Door Del. Charges", f.doorDelCharges],
            ["St. Charges", f.stCharges],
            ["Other Charges", f.otherCharges],
          ].map(([rowLabel, rowValue]) => (
            <div key={rowLabel} className="grid grid-cols-[1.3fr_1fr] border-b border-black text-[0.8em]">
              <span className="border-r border-black px-[0.3em]">{rowLabel}</span>
              <span className="px-[0.3em] text-right">{fmt(rowValue)}</span>
            </div>
          ))}
          <div className="grid grid-cols-[1.3fr_1fr] text-[0.85em] font-semibold">
            <span className="border-r border-black px-[0.3em]">Total</span>
            <span className="px-[0.3em] text-right">{total ? total.toFixed(2) : ""}</span>
          </div>
        </div>
      </div>

      {/* Bottom row */}
      <div className="mt-[0.2em] grid grid-cols-[1.1fr_0.9fr_1.2fr_0.8fr]">
        <div className={cell}>
          <div className="text-[0.8em] font-semibold">FREIGHT :</div>
          <div className="flex flex-wrap gap-2">
            <Radio checked={f.freightPayableBy === "Consignee"} label="CONSIGNEE" />
            <Radio checked={f.freightPayableBy === "TBB-Consignor"} label="TBB-CONSIGNOR" />
            <Radio checked={f.freightPayableBy === "To-Pay"} label="TO-PAY" />
          </div>
          <div className="mt-[0.3em] text-[0.8em] font-semibold">GSTIN : PAYABLE BY</div>
          <div className="flex flex-wrap gap-2">
            <Radio checked={f.gstinPayableBy === "Goods Transport Agency"} label="GOODS TRANSPORT AGENCY" />
            <Radio checked={f.gstinPayableBy === "Consignee"} label="CONSIGNEE" />
            <Radio checked={f.gstinPayableBy === "Consignor"} label="CONSIGNOR" />
          </div>
        </div>
        <div className={cell}>
          <span className={label}>Vehicle No.</span>
          <span className={`${value} text-[1.1em] font-semibold`}>{f.lorryNo}</span>
        </div>
        <div className={`${cell} flex flex-col justify-end text-center`}>
          <div className="text-[0.85em] font-semibold italic">For {head.companyName}</div>
          <div className="mt-[1.5em] text-[0.8em]">(Authorised Signature)</div>
        </div>
        <div className={cell}>
          <span className={label}>CENVAT COPY ATTACHED</span>
          <div className="mt-[0.2em] flex gap-3">
            <Radio checked={f.cenvatCopyAttached === "Yes"} label="YES" />
            <Radio checked={f.cenvatCopyAttached === "No"} label="NO" />
          </div>
        </div>
      </div>
    </div>
  );
};

export default KgnBiltyDocument;
