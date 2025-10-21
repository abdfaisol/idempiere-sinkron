import { Request, Response } from "express";
import callGateFromReq from "../lib/gateClient";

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

      const result = await callGateFromReq(req, {
        client: "mandiri",
        action: "getInvoiceVirtualAccount",
        data: { ...body },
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
    return res.status(500).json({ error: "internal_error" });
  }
}
