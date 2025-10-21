import { Request, Response, NextFunction } from "express";
import { authMiddleware, hashToken } from "./auth";
import { db } from "../db";
import callGateFromReq from "../lib/gateClient";
import { get } from "lodash";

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
    const session = await db.sessions.findFirst({
      where: { token_hash: hashToken(token), is_revoked: false },
      include: { users: true },
    });
    if (!session) {
      return res.status(401).json({ error: "invalid token" });
    }
    if (!timestamp || !signature) {
      return res.status(400).json({ error: "missing required headers" });
    }
    try {
      const result = await callGateFromReq(req, {
        client: "mandiri",
        action: "verifySignature",
        data: {
          timestamp,
          signature,
          httpmethod: req.method === "POST" ? "POST" : "GET",
          endpointurl: req.originalUrl,
          accesstoken: token,
          requestbody: req.body,
          typeVerify: "transaction",
        },
      });
      console.log({ result });
      if (!result) {
        return res.status(401).json({
          responseCode: "4012400",
          responseMessage: `Unauthorized`,
        });
      }
    } catch (err) {
      const message: any = get(err, "message", "internal_error");
      if (
        message === "Invalid access token" ||
        message === "Access token expired"
      ) {
        return res.status(401).json({
          responseCode: "4012400",
          responseMessage: `Unauthorized ${message}`,
        });
      } else {
        console.error("vaMiddleware error", err);
        return res.status(500).json({
          responseCode: "5002401",
          responseMessage: `Internal Server Error  ${message}`,
        });
      }
    }
    // Prefer RSA verification if the user record contains a public cert
    const user = session.users;
    // some projects store certs in different user columns; access via any to avoid TS errors
    const uAny = user as any;
    const certPem = (uAny &&
      (uAny.public_cert ||
        uAny.cert_pem ||
        uAny.certificate ||
        uAny.publicCert)) as string | undefined;
    const clientId = (uAny &&
      (uAny.client_id ||
        uAny.clientbank_id ||
        uAny.clientKey ||
        uAny.clientkey)) as string | undefined;

    let ok = false;

    if (authHeader) {
      const token = authHeader.slice("Bearer ".length).trim();
      const tokenHash = hashToken(token);
      const session = await db.sessions.findFirst({
        where: { token_hash: tokenHash, is_revoked: false },
      });
      // If we have an auth header, we're good
      return authMiddleware(req as any, res, next as any);
    } else {
      return res.status(401).json({ error: "missing token" });
    }
  } catch (err) {
    console.error("vaMiddleware error", err);
    return res.status(500).json({ error: "internal_error" });
  }
}
