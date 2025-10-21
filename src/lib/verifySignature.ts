import fs from "fs";
import crypto from "crypto";
import path from "path";

export function readCertAsPEM(filePath: string): string {
  const raw = fs.readFileSync(filePath);
  const text = raw.toString("utf8").trim();

  // already PEM
  if (text.includes("-----BEGIN CERTIFICATE-----")) return text;

  // DER -> PEM
  const b64 = raw.toString("base64");
  // wrap at 64 chars per PEM spec
  const wrapped = b64.match(/.{1,64}/g)?.join("\n") || b64;
  return `-----BEGIN CERTIFICATE-----\n${wrapped}\n-----END CERTIFICATE-----\n`;
}

// --- Util: validasi timestamp and tolerance ---
export function parseIso(ts: string): Date | null {
  const d = new Date(String(ts));
  return isNaN(d.getTime()) ? null : d;
}

export function isFresh(tsStr: string, skewMin = 5) {
  const d = parseIso(tsStr);
  if (!d) return { ok: false, reason: "Invalid ISO-8601 timestamp" };
  const now = new Date();
  const diffMs = Math.abs(now.getTime() - d.getTime());
  const ok = diffMs <= skewMin * 60 * 1000;
  return ok
    ? { ok: true }
    : { ok: false, reason: `Timestamp too far: ${Math.round(diffMs / 1000)}s` };
}

// Verify RSA-SHA256 signature for a provided string (stringToVerify)
export function verifyRsaSignature({
  stringToVerify,
  signatureBase64,
  certPem,
}: {
  stringToVerify: string;
  signatureBase64: string;
  certPem: string;
}): boolean {
  if (!signatureBase64) return false;
  const sigBuf = Buffer.from(
    String(signatureBase64).replace(/\s+/g, ""),
    "base64"
  );
  try {
    const publicKey = crypto.createPublicKey(certPem);
    const ok = crypto.verify(
      "RSA-SHA256",
      Buffer.from(stringToVerify, "utf8"),
      publicKey,
      sigBuf
    );
    return ok;
  } catch (err) {
    return false;
  }
}

// Convenience: verify signature against default Mandiri cert (path relative to project)
export async function verifySignature({
  stringToVerify,
  signatureBase64,
  certPath,
}: {
  stringToVerify: string;
  signatureBase64: string;
  certPath?: string;
}): Promise<boolean> {
  const CERT_PATH =
    certPath || path.join(__dirname, "../../public/mandiri/midsuit.cer");
  try {
    const certPem = readCertAsPEM(CERT_PATH);
    return verifyRsaSignature({ stringToVerify, signatureBase64, certPem });
  } catch (err) {
    return false;
  }
}
