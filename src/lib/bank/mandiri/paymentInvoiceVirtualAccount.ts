import { database, users } from "@prisma/client";
import { get } from "lodash";
import db from "../../../db";
import lo from "../../lodash";
import Decimal from "decimal.js";
const twoDigits = (n: number) => String(n).padStart(2, "0");
export const formatMoney = (v: any) => {
  const d = new Decimal(v ?? 0);
  return d.toDecimalPlaces(2, Decimal.ROUND_CEIL).toFixed(2);
};
export default async function ({
  user,
  session,
  data,
}: {
  user: users & { database?: database | null };
  session: any;
  data: any;
}) {
  const invoice = await db.invoice.findFirst({
    where: {
      tenant_id: user.tenant_id,
      inquiryRequestId: get(data, "inquiryRequestId"),
    },
    include: {
      invoice_lines: true,
    },
  });
  if (!invoice) {
    throw new Error("Invoice not found for the given inquiryRequestId");
  }
  if (formatMoney(invoice.amount) !== get(data, "paidAmount.value")) {
    throw new Error("Paid amount does not match invoice amount");
  }

  if (!user.database) throw new Error("User database information is missing");

  const lines = get(invoice, "invoice_lines", []);
  const flagAdvise = get(data, "flagAdvise") === "Y" ? true : false;
  if (!flagAdvise) {
    const transaction = await db.transactions.create({
      data: {
        tenant_id: user.tenant_id,
        bank_id: user.bank_id,
        amount: invoice.amount as any,
        description: `Payment for Virtual Account ${invoice.inquiryRequestId}`,
        is_pay: false,
        status: "DRAFT",
        c_bpartner_id: get(invoice, "c_bpartner_id"),
        paymentRequestId: get(data, "paymentRequestId"),
        paidBills: get(data, "paidBills"),
        hashedSourceAccountNo: get(data, "hashedSourceAccountNo"),
        flagAdvise: get(data, "flagAdvise"),
        partnerServiceId: get(data, "partnerServiceId"),
        customerNo: get(data, "customerNo"),
        virtualAccountNo: get(data, "virtualAccountNo"),
        referenceNo: get(data, "referenceNo"),
        channelCode: get(data, "channelCode"),
        db_id: get(user, "database.db_id"),
        trxDateTime: get(data, "trxDateTime")
          ? new Date(get(data, "trxDateTime"))
          : null,
      },
    });
    if (!transaction) throw new Error("Failed to create invoice record");
    const transactions: any[] = [];
    lines.map((item, index) => {
      transactions.push(
        db.transactions_lines.create({
          data: {
            transaction_id: transaction.id,
            description: get(item, "description"),
            line_no: get(item, "line_no"),
            amount: lo.get(item, "grandtotal", 0),
            c_invoice_id: get(item, "c_invoice_id"),
            db_id: lo.get(user, "database.db_id"),
            bank_id: get(user, "bank_id"),
            tenant_id: get(user, "tenant_id"),
          },
        })
      );
    });
    if (transactions.length > 0) await db.$transaction(transactions);
  }

  return {
    paymentFlagStatus: "00",
    paymentFlagReason: {
      english: "Successful",
      indonesia: "Sukses",
    },
    paymentRequestId: get(data, "paymentRequestId"),
    partnerServiceId: get(data, "partnerServiceId"),
    customerNo: get(data, "customerNo"),
    virtualAccountNo: get(data, "virtualAccountNo"),
    virtualAccountName: get(invoice, "virtualAccountName"),
    totalAmount: {
      value: formatMoney(invoice.amount),
      currency: "IDR",
    },
    trxDateTime: get(data, "trxDateTime"),
  };
}
