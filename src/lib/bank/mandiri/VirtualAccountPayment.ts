import { get } from "lodash";
import { db } from "../../../db";
import axios from "axios";
import { formatTimestamp } from "../../formatTimestamp";
import generateSignatureService from "./generateSignatureService";
import { getParameter } from "../../getParameter";
export default async function ({ data }: { data: any }) {
  const endpointurl = "/api/v1.0/transfer-va/payment";
  const user = await db.users.findFirst({
    where: {
      clientbank_id: data.clientbank_id,
    },
    include: { banks: true, database: true, parameters: true },
  });
  if (!user) throw new Error("User not found");
  const timestamp = formatTimestamp();
  const signatureService = await generateSignatureService({
    data: {
      accessToken: data.accessToken,
      timestamp,
      isGenerateNewToken: true,
      client_secret: getParameter(user, "client_secret") || "",
      endpointurl,
      body: get(data, "requestBody", {}),
    },
    user,
  });
  data.accessToken = signatureService.accessToken;
  data.timestamp = signatureService.timestamp;
  data.signature = signatureService.signature;
  const clientId = data.clientbank_id;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-PARTNER-ID": clientId,
    "X-TIMESTAMP": data.timestamp,
    "X-SIGNATURE": data.signature,
    Authorization: `Bearer ${data.accessToken}`,
    "X-EXTERNAL-ID": data.external_id,
    "CHANNEL-ID": data.channel_id,
  };
  const mandiriUrl = String(get(user, "endpoint") || process.env.PAYMENT_URL);

  const resp = await axios.post(
    mandiriUrl + endpointurl,
    { ...get(data, "requestBody", {}) },
    {
      headers,
      timeout: 15000,
    }
  );
  return {
    ...resp.data,
    timestamp: data.timestamp,
  };
}
