import { database, users } from "@prisma/client";
import { getCBPartnerVA } from "../../getCBPartnerVA";
import { get } from "lodash";
import db from "../../../db";
import lo from "../../lodash";
import Decimal from "decimal.js";
const twoDigits = (n: number) => String(n).padStart(2, "0");
export const formatMoney = (v: any, decimal?: boolean) => {
  const d = new Decimal(v ?? 0);
  if (decimal) {
    return d.toDecimalPlaces(2, Decimal.ROUND_CEIL);
  }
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
  // sample implementation — adapt to real bank payload and API calls
  const { invoiceId } = data || {};
  if (!user.database) throw new Error("User database information is missing");
  // For demo, return a mocked VA info
  const c_bpartner = await getCBPartnerVA({
    virtualAccountNo: invoiceId,
    dbName: get(user, "database.name", ""),
  });

  if (!c_bpartner) {
    throw new Error("C_BPartner_ID not found for the given Virtual Account No");
  }
  const grandtotal = await db.rv_openitem.aggregate({
    _sum: {
      grandtotal: true,
    },
    where: {
      c_bpartner_id: c_bpartner.c_bpartner_id,
      db_id: user.database.db_id,
      is_pay: "N",
    },
  });
  // console.log({
  //   _sum: {
  //     grandtotal: true,
  //   },
  //   where: {
  //     c_bpartner_id: c_bpartner.c_bpartner_id,
  //     db_id: user.database.db_id,
  //     is_pay: "N",
  //   },
  // });
  if (lo.get(grandtotal, "_sum.grandtotal") === null) {
    throw new Error(
      "No outstanding amount found for the given Virtual Account No"
    );
  }
  const lines = await db.rv_openitem.findMany({
    where: {
      c_bpartner_id: c_bpartner.c_bpartner_id,
      db_id: user.database.db_id,
      is_pay: "N",
    },
  });
  const invoice = await db.invoice.create({
    data: {
      tenant_id: user.tenant_id,
      bank_id: user.bank_id,
      amount: formatMoney(grandtotal._sum.grandtotal, true) || 0,
      description: `Payment for Virtual Account ${invoiceId}`,
      is_pay: false,
      status: "DRAFT",
      c_bpartner_id: get(c_bpartner, "c_bpartner_id"),
      inquiryRequestId: get(data, "inquiryRequestId"),
      partnerServiceId: get(data, "partnerServiceId"),
      customerNo: get(data, "customerNo"),
      virtualAccountNo: get(data, "virtualAccountNo"),
      trxDateInit: get(data, "trxDateInit")
        ? new Date(get(data, "trxDateInit"))
        : null,
      channelCode: get(data, "channelCode"),
      db_id: get(user, "database.db_id"),
      date: get(data, "trxDateInit")
        ? new Date(get(data, "trxDateInit"))
        : null,
    },
  });
  if (!invoice) throw new Error("Failed to create invoice record");
  const transactions: any[] = [];
  const billDetails: any[] = [];
  lines.map((item, index) => {
    billDetails.push({
      billCode: twoDigits(index + 1),
      billName: get(item, "documentno"),
      billAmount: {
        value: formatMoney(lo.get(item, "grandtotal", 0)),
        currency: "IDR",
      },
    });
    transactions.push(
      db.invoice_lines.create({
        data: {
          invoice_id: invoice.id,
          description: get(item, "description"),
          billcode: twoDigits(index + 1),
          line_no: index + 1,
          billname: get(item, "documentno"),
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

  return {
    inquiryStatus: "00",
    inquiryReason: {
      english: "Successful",
      indonesia: "Sukses",
    },
    inquiryRequestId: get(data, "inquiryRequestId"),
    partnerServiceId: get(data, "partnerServiceId"),
    customerNo: get(data, "customerNo"),
    virtualAccountNo: get(data, "virtualAccountNo"),
    virtualAccountName: get(c_bpartner, "name"),
    totalAmount: {
      value: formatMoney(lo.get(grandtotal, "_sum.grandtotal", 0)),
      currency: "IDR",
    },
    billDetails: billDetails,
    feeAmount: {
      value: "0.00",
      currency: "IDR",
    },
  };
}
