import { database, users } from "@prisma/client";
import { get } from "lodash";
import fs from "fs";
import path from "path";
import db from "../../../db";
import stringifyMandiri from "./stringifyMandiri";
import { readCertAsPEM, verifyRsaSignature } from "../../verifySignature";
import { hashToken } from "../../../middleware/auth";
export default async function ({
  user,
  session,
  data,
}: {
  user: users & { database?: database | null };
  session: any;
  data: any;
}) {
  const typeVerify = get(data, "typeVerify");
  if (typeVerify === "transaction") {
    const pattern =
      "{httpmethod}:{endpointurl}:{accesstoken}:{requestbody}:{timestamp}";
    const sessions = await db.sessions.findFirst({
      where: {
        token_hash: hashToken(get(data, "accesstoken")),
      },
    });
    if (!sessions) {
      throw new Error("Invalid access token");
    }
    // expired check
    if (sessions.expires_at) {
      const exp = new Date(sessions.expires_at);
      if (exp.getTime() < Date.now()) {
        throw new Error("Access token expired");
      }
    }
    const hashBody = await stringifyMandiri({
      user,
      session,
      data: get(data, "requestbody"),
    });
    const stringToSign = pattern
      .replace("{httpmethod}", get(data, "httpmethod").toUpperCase())
      .replace("{endpointurl}", get(data, "endpointurl"))
      .replace("{accesstoken}", get(data, "accesstoken"))
      .replace("{requestbody}", hashBody)
      .replace("{timestamp}", get(data, "timestamp"));
    console.log(stringToSign);
    const pathPublicKey = user.public_key_file;
    console.log(user);
    if (!pathPublicKey) {
      throw new Error("No public key file associated with the user");
    }
    const fullPath = path.join(
      __dirname,
      "..",
      "..",
      "..",
      "..",
      pathPublicKey
    );
    if (!fs.existsSync(fullPath)) {
      throw new Error("Public key file not found");
    }
    const cerPem = readCertAsPEM(fullPath);
    console.log({
      stringToVerify: stringToSign,
      signatureBase64: get(data, "signature"),
      certPem: cerPem,
    });
    const result = verifyRsaSignature({
      stringToVerify: stringToSign,
      signatureBase64: get(data, "signature"),
      certPem: cerPem,
    });
    return result;
  } else if (typeVerify === "signature") {
    const pattern = "{client_id}|{timestamp}";
    const stringToVerify = pattern
      .replace("{client_id}", get(data, "client_id"))
      .replace("{timestamp}", get(data, "timestamp"));
    const pathPublicKey = user.public_key_file;
    if (!pathPublicKey) {
      throw new Error("No public key file associated with the user");
    }
    const fullPath = path.join(
      __dirname,
      "..",
      "..",
      "..",
      "..",
      pathPublicKey
    );

    if (!fs.existsSync(fullPath)) {
      throw new Error("Public key file not found");
    }
    const cerPem = readCertAsPEM(fullPath);
    const result = verifyRsaSignature({
      stringToVerify: stringToVerify,
      signatureBase64: get(data, "signature"),
      certPem: cerPem,
    });
    return result;
  } else {
    throw new Error("Invalid typeVerify");
  }
}
