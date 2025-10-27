import { Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { hashToken } from "../middleware/auth";
import db from "../db";
import { formatTimestamp } from "../lib/formatTimestamp";
import callGate from "../lib/gate";
import { getParameter } from "../lib/getParameter";
import { get } from "lodash";

function loadCertForUser(user: any): string | null {
  // try deriving .cer from private_key_file
  try {
    if (user && user.private_key_file) {
      const p = path.join(__dirname, "..", "..", user.private_key_file);
      const cer = p.replace(/\.[^.]+$/, ".cer");
      if (fs.existsSync(cer)) return fs.readFileSync(cer, "utf8");

      // if there's a PEM instead of CER, try to derive public cert from it
      const pem = p.replace(/\.[^.]+$/, ".pem");
      if (fs.existsSync(pem)) {
        const pemBuf = fs.readFileSync(pem);
        const pemStr = pemBuf.toString("utf8");

        // If it's already a public cert/key, try to return it directly
        if (
          /-----BEGIN CERTIFICATE-----/.test(pemStr) ||
          /-----BEGIN PUBLIC KEY-----/.test(pemStr)
        ) {
          return pemStr;
        }

        // If it's a private key (possibly encrypted), attempt to derive public key using optional paraphrase
        try {
          const passphrase =
            user?.paraphrase || process.env.PRIVATE_KEY_PASSPHRASE || undefined;
          // createPrivateKey works for both encrypted and unencrypted PEMs
          const keyObject = crypto.createPrivateKey({
            key: pemBuf,
            format: "pem",
            passphrase,
          });
          const pubPem = keyObject.export({
            type: "spki",
            format: "pem",
          }) as string;
          return pubPem;
        } catch (e) {
          // fallback: return raw pem string (verification may still work if it's a cert)
          return pemStr;
        }
      }
    }
  } catch {}

  return null;
}

export async function b2bAccessToken(req: Request, res: Response) {
  try {
    const clientKey = (req.headers["x-client-key"] ||
      req.headers["X-CLIENT-KEY"] ||
      req.headers["x-client-key" as any]) as string;
    const timestamp = (req.headers["x-timestamp"] ||
      req.headers["X-TIMESTAMP"] ||
      req.body.timestamp) as string;
    let signature = (req.headers["x-signature"] ||
      req.headers["X-SIGNATURE"] ||
      req.body.signature) as string;

    if (!clientKey || !timestamp || !signature) {
      return res.status(400).json({
        responseCode: "4000001",
        responseMessage: "Missing required headers",
      });
    }
    const signatureSession = await db.sessions.findFirst({
      where: {
        signature: signature,
      },
      include: {
        users: {
          include: {
            database: true,
            parameters: true,
            tenants: true,
            banks: true,
          },
        },
      },
    });
    if (!signatureSession) {
      return res.status(401).json({
        responseCode: "4017300",
        responseMessage: "Unauthorized. Signature not found",
      });
    } else if (signatureSession.expires_at) {
      const exp = new Date(signatureSession.expires_at);
      if (exp < new Date()) {
        return res.status(401).json({
          responseCode: "4017300",
          responseMessage: "Unauthorized. Signature expired",
        });
      }
    }

    // normalize signature (remove whitespace/newlines)
    signature = signature.replace(/\s+/g, "");
    // find user by client key
    const user = await db.users.findFirst({
      where: { clientbank_id: String(clientKey) },
    });
    if (!user)
      return res.status(401).json({
        responseCode: "4017300",
        responseMessage: "Unauthorized. Client ID not found",
      });

    // load cert
    const certPem = loadCertForUser(user);
    if (!certPem)
      return res.status(500).json({
        responseCode: "4017300",
        responseMessage:
          "Unauthorized. No public certificate available for client",
      });

    const stringToVerify = `${clientKey}|${timestamp}`;
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(stringToVerify);
    verifier.end();
    const sigBuf = Buffer.from(signature, "base64");
    const ok = verifier.verify(certPem, sigBuf);
    if (!ok)
      return res.status(401).json({
        responseCode: "4017300",
        responseMessage: "Invalid signature format",
      });

    // validate grant type
    const grantType =
      (req.body && req.body.grantType) || req.body.grant_type || "";
    if (String(grantType).toLowerCase() !== "client_credentials") {
      return res.status(400).json({
        responseCode: "4000004",
        responseMessage: "Unsupported grantType",
      });
    }

    // generate token and store session
    const token = crypto.randomBytes(48).toString("hex");
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // expired 15 minute
    await db.auth_logs.create({
      data: {
        user_id: user.user_id,
        action: "login",
        status: "success",
        message: "user logged in",
      },
    });
    await db.sessions.create({
      data: {
        user_id: user.user_id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    });

    return res.json({
      responseCode: "2007300",
      responseMessage: "Success",
      accessToken: token,
      tokenType: "Bearer",
      expiresIn: formatTimestamp(expiresAt),
    });
  } catch (err: any) {
    console.error("b2bAccessToken error", err);
    return res
      .status(500)
      .json({ responseCode: "5000000", responseMessage: "internal error" });
  }
}

export async function signatureBank(req: Request, res: Response) {
  try {
    const clientKey = (req.headers["x-token-key"] ||
      req.headers["X-TOKEN-KEY"] ||
      req.headers["x-token-key" as any]) as string;
    const data = req.body || {};
    const requiredHeader = ["X-TOKEN-KEY"];
    const requiredBody = ["endpointurl", "requestBody"];
    for (const h of requiredHeader) {
      if (!req.headers[h.toLowerCase()]) {
        return res.status(400).json({ error: `missing header ${h}` });
      }
    }
    for (const b of requiredBody) {
      if (!data[b]) {
        return res.status(400).json({ error: `missing body ${b}` });
      }
    }
    const user = await db.users.findFirst({
      where: { token_access: clientKey },
      include: {
        parameters: true,
      },
    });
    if (!user) {
      return res.status(401).json({
        responseCode: "4017300",
        responseMessage: "Unauthorized. Client ID not found",
      });
    }
    const signature = await callGate({
      client: "mandiri",
      action: "generateSignatureService",
      data: {
        isGenerateNewToken: true,
        client_secret: getParameter(user, "client_secret") || "",
        endpointurl: get(data, "endpointurl", ""),
        body: get(data, "requestBody", {}),
      },
      user,
    });

    return res.json({
      ...signature,
    });
  } catch (err: any) {
    console.error("b2bAccessToken error", err);
    return res
      .status(500)
      .json({ responseCode: "5000000", responseMessage: "internal error" });
  }
}
