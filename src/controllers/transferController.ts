import { Request, Response } from "express";
import getTokenAuth from "../lib/getTokenAuth";
import { getUserFromToken } from "../middleware/auth";
import { dbQueryClient } from "../lib/dbQueryClient";
import { get, isEmpty } from "lodash";
import db from "../db";
import { v7 } from "uuid";
import { formatTimestamp } from "../lib/formatTimestamp";
import { formatMoney } from "../lib/bank/mandiri/getInvoiceVirtualAccount";
import callGate from "../lib/gate";
import { getParameter } from "../lib/getParameter";

export async function inquiry(req: Request, res: Response) {
  try {
    const { version } = req.params;
    if (version === "v1") {
      const body = req.body || {};
      const requiredBody = [
        "partnerServiceId",
        "customerNo",
        "virtualAccountNo",
        "trxDateInit",
        "amount",
        "inquiryRequestId",
      ];
      for (const f of requiredBody) {
        if (body[f] === undefined || body[f] === null) {
          return res.status(400).json({ error: `missing body field ${f}` });
        }
      }
      const parameters = await db.parameters.findFirst({
        where: {
          param_key: "partnerServiceId",
          param_value: get(body, "partnerServiceId"),
        },
      });
      const user = await db.users.findFirst({
        where: { user_id: parameters?.user_id },
        include: {
          database: true,
          banks: true,
          parameters: true,
          tenants: true,
        },
      });
      const result = await callGate({
        client: "mandiri",
        action: "getInvoiceVirtualAccount",
        data: { ...body },
        user: user,
      });

      return res.status(200).json({
        responseCode: "2002400",
        responseMessage: "Successful",
        virtualAccountData: result,
      });
    } else {
      return res.status(400).json({ error: "unsupported version" });
    }
  } catch (err) {
    console.error("transfer inquiry error:", err);
    return res
      .status(500)
      .json({ error: "internal_error", message: get(err, "message") });
  }
}

export async function MidsuitPayment(req: Request, res: Response) {
  const data = req.body || {};
  const timestamp = formatTimestamp();
  const token = await getTokenAuth(req);
  const userToken = await getUserFromToken(token);
  const user = get(userToken, "user");
  if (!user) {
    return res.status(401).json({ error: "invalid token" });
  }
  if (!get(user, "database")) {
    return res.status(400).json({ error: "user has no database assigned" });
  }
  const result = await dbQueryClient({
    name: get(user, "database.name") || "",
    action: "first",
    query: `
      select * from c_payment where c_payment_id = ${get(
        data,
        "c_payment_id",
        0
      )}`,
  });
  if (!result) {
    return res.status(404).json({ error: "payment not found" });
  }
  if (get(data, "amount") != get(result, "payamt")) {
    return res.status(400).json({ error: "amount mismatch" });
  }
  if (isEmpty(get(data, "bank_code"))) {
    return res.status(400).json({ error: "invalid bank code" });
  }
  const bankCode = await db.bank_code.findFirst({
    where: { code: String(get(data, "bank_code")) },
  });
  if (!bankCode) {
    return res.status(400).json({ error: "unsupported bank code midsuit" });
  }
  const bankCodeUser = String(get(user, "banks.code"));
  if (isEmpty(bankCodeUser)) {
    return res.status(400).json({ error: "user has no bank assigned" });
  }
  const partnerReferenceNo = v7();
  let requestBody: any = {
    partnerReferenceNo: partnerReferenceNo,
    amount: {
      value: formatMoney(get(data, "amount")),
      currency: "IDR",
    },
    beneficiaryAccountNo: get(data, "accountno"),
    beneficiaryEmail: get(data, "email"),
    currency: "IDR",
    customerReference: get(result, "documentno"),
    // feeType: "BEN", BIAYA ADMIN
    remark: get(result, "documentno"),
    sourceAccountNo: getParameter(user, "sourceaccountno"),
    transactionDate: timestamp,
    originatorInfos: [
      {
        originatorCustomerNo: getParameter(user, "originatorCustomerNo"),
        originatorCustomerName: getParameter(user, "originatorCustomerName"),
        originatorBankCode: bankCodeUser,
      },
    ],
  };
  let isRTKGS = get(data, "amount") >= 100000000;
  if (isRTKGS || bankCode.code !== bankCodeUser) {
    requestBody = {
      ...requestBody,
      beneficiaryAccountName: get(data, "accountname"),
      beneficiaryBankCode: get(bankCode, "code"),
      beneficiaryCustomerResidence: "1",
      beneficiaryCustomerType: "1",
      senderCustomerResidence: "1",
      senderCustomerType: "2",
    };
  }

  if (isRTKGS) {
    // method RTGS
    const result = await callGate({
      action: "TransferRTGS",
      client: "mandiri",
      data: {
        clientbank_id: get(user, "clientbank_id"),
        requestBody,
        external_id: getParameter(user, "external_id"),
        channel_id: getParameter(user, "channel_id"),
      },
    });
    return res.status(200).json(result);
  } else if (bankCode.code !== bankCodeUser) {
    // method SKN
    const result = await callGate({
      action: "TransferSKN",
      client: "mandiri",
      data: {
        clientbank_id: get(user, "clientbank_id"),
        requestBody,
        external_id: getParameter(user, "external_id"),
        channel_id: getParameter(user, "channel_id"),
      },
    });
    return res.status(200).json(result);
  } else if (bankCode.code === bankCodeUser) {
    // method Inhouse
    const result = await callGate({
      action: "TransferInhouse",
      client: "mandiri",
      data: {
        clientbank_id: get(user, "clientbank_id"),
        requestBody,
        external_id: getParameter(user, "external_id"),
        channel_id: getParameter(user, "channel_id"),
      },
    });
    return res.status(200).json(result);
  }
}
