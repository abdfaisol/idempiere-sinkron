import { Request, Response } from "express";
import callGateFromReq from "../lib/gateClient";
import { get } from "lodash";

export async function payment(req: Request, res: Response) {
  try {
    const { version } = req.params;
    if (version === "v1") {
      const body = req.body || {};
      const requiredBody = [
        "partnerServiceId",
        "customerNo",
        "virtualAccountNo",
        "virtualAccountName",
        "trxDateTime",
        "channelCode",
        "referenceNo",
        "hashedSourceAccountNo",
        "paymentRequestId",
        "paidBills",
        "flagAdvise",
      ];
      for (const f of requiredBody) {
        if (body[f] === undefined || body[f] === null) {
          return res.status(400).json({ error: `missing body field ${f}` });
        }
      }
      try {
        const result = await callGateFromReq(req, {
          client: "mandiri",
          action: "paymentInvoiceVirtualAccount",
          data: { ...body },
        });

        return res.status(200).json({
          responseCode: "2002500",
          responseMessage: "Successful",
          virtualAccountData: result,
        });
      } catch (ex) {
        const message: any = get(ex, "message", "internal_error");
        if (message === "Paid amount does not match invoice amount") {
          return res
            .status(404)
            .json({ responseCode: "4042513", responseMessage: message });
        } else {
          return res
            .status(500)
            .json({ responseCode: "5002500", responseMessage: message });
        }
      }
    } else {
      return res.status(400).json({ error: "unsupported version" });
    }
  } catch (err) {
    console.error("transfer inquiry error:", err);
    return res.status(500).json({ error: "internal_error" });
  }
}
