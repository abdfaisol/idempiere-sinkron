import { Request, Response, NextFunction } from "express";
import { db } from "../db";
import { get } from "lodash";
import generateSignatureService from "../lib/bank/mandiri/generateSignatureService";
import { getParameter } from "../lib/getParameter";

export async function vaMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const timestamp = (req.header("x-timestamp") ||
      req.header("X-TIMESTAMP")) as string;
    const signature = (req.header("x-signature") ||
      req.header("X-SIGNATURE")) as string;
    const authHeader =
      req.header("Authorization") || req.header("authorization");
    const token = authHeader ? authHeader.slice("Bearer ".length).trim() : null;
    if (!token) {
      return res.status(401).json({ error: "missing token" });
    }
    const data = req.body || {};
    if (!get(data, "partnerServiceId")) {
      return res.status(400).json({
        responseCode: "2002400",
        responseMessage: `Invalid Mandatory Field partnerServiceId`,
      });
    }
    const parameters = await db.parameters.findFirst({
      where: {
        param_key: "partnerServiceId",
        param_value: get(data, "partnerServiceId"),
      },
    });
    if (!parameters) {
      return res.status(404).json({
        responseCode: "4042412",
        responseMessage: `Invalid partnerServiceId`,
      });
    }
    const users = await db.users.findFirst({
      where: { user_id: parameters.user_id },
      include: { database: true, banks: true, parameters: true, tenants: true },
    });
    const signatureService = await generateSignatureService({
      data: {
        accessToken: token,
        timestamp: timestamp,
        isNewTimestamp: false,
        isGenerateNewToken: false,
        client_secret: getParameter(users, "client_secret") || "",
        endpointurl: req.originalUrl,
        body: data,
      },
      user: users as any,
    });
    const signatureServiceResult = signatureService.signature;
    if (signatureServiceResult !== signature) {
      return res.status(401).json({
        responseCode: "4012400",
        responseMessage: `Unauthorized. Invalid signature`,
      });
    }
    next();
  } catch (err) {
    console.error("vaMiddleware error", err);
    return res
      .status(500)
      .json({ error: "internal_error", message: get(err, "message") });
  }
}
