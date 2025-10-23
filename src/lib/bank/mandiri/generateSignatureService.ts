import { get } from "lodash";
import axios from "axios";
import { banks, database, users } from "@prisma/client";
import generateSignatureAuth from "./generateSignatureAuth";
import getToken from "./getToken";
export default async function ({
  data,
  user,
}: {
  data: any;
  user: users & { database?: database | null; banks?: banks | null };
}) {
  const isGenerateNewToken = get(data, "isGenerateNewToken", false);
  let timestamp = data.timestamp;
  let accessToken = data.accessToken;
  if (isGenerateNewToken) {
    const signatureAuth = await generateSignatureAuth({
      data: {
        clientbank_id: user.clientbank_id,
      },
    });
    timestamp = signatureAuth.timestamp;
    const tokenAuth = await getToken({
      data: {
        clientbank_id: user.clientbank_id,
        timestamp: signatureAuth.timestamp,
        signature: signatureAuth.signature,
      },
    });
    accessToken = tokenAuth.accessToken;
  }
  const clientId = data.client_secret;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-CLIENT-SECRET": clientId,
    "X-TIMESTAMP": timestamp,
    HttpMethod: "POST",
    EndpoinUrl: data.endpointurl,
    AccessToken: accessToken,
  };
  const mandiriUrl = String(get(user, "endpoint") || process.env.PAYMENT_URL);
  console.log({
    url: `${mandiriUrl}/api/v1.0/utilities/signature-service`,
    headers,
    body: { ...get(data, "body", {}) },
  });
  const resp = await axios.post(
    `${mandiriUrl}/api/v1.0/utilities/signature-service`,
    { ...get(data, "body", {}) },
    {
      headers,
      timeout: 15000,
    }
  );
  return { ...resp.data, timestamp, accessToken };
}
