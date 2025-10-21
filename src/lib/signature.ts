import crypto from "crypto";

export function verifySignature(
  payloadJson: string,
  timestamp: string,
  secret: string,
  signatureBase64: string
) {
  try {
    const h = crypto.createHmac("sha256", secret);
    h.update(`${timestamp}|${payloadJson}`);
    const expected = h.digest("base64");
    const expBuf = Buffer.from(expected, "utf8");
    const sigBuf = Buffer.from(signatureBase64, "utf8");
    if (expBuf.length !== sigBuf.length) return false;
    return crypto.timingSafeEqual(expBuf, sigBuf);
  } catch (err) {
    return false;
  }
}

export function verifyRsaSignature(
  stringToVerify: string,
  signatureBase64: string,
  certPem: string
) {
  try {
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(stringToVerify, "utf8");
    verifier.end();
    const sigBuf = Buffer.from(signatureBase64.replace(/\s+/g, ""), "base64");
    return verifier.verify(certPem, sigBuf);
  } catch (err) {
    return false;
  }
}
