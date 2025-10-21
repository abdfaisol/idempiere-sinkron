import { get } from "lodash";
import { createSignature } from "../../../controllers/signController";
import { db } from "../../../db";
import { formatTimestamp } from "../../formatTimestamp";
import axios from "axios";
export default async function ({ data, session }: { data: any; session: any }) {
  const user = await db.users.findFirst({
    where: {
      clientbank_id: data.clientbank_id,
    },
  });
  if (!user) throw new Error("User not found");
  const clientId = data.clientbank_id;
  const timestamp = formatTimestamp();
  const signature = await createSignature({
    client_id: clientId,
    data: {
      timestamp,
      accesstoken: data?.token,
      endpointurl: "/v1/transfer-va/payment",
      httpmethod: "POST",
      requestbody: data?.requestbody,
    },
    passphrase: get(user, "pharaphrase") as any,
    pattern:
      "{httpmethod}:{endpointurl}:{accesstoken}:{requestbody}:{timestamp}",
  });
  if (!signature) throw new Error("Failed to create signature");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-CLIENT-KEY": clientId,
    "X-TIMESTAMP": timestamp,
    "X-SIGNATURE": signature,
    "X-PARTNER-ID": "BMRI",
    "X-EXTERNAL-ID": "1234567890",
    "CHANNEL-ID": "IBANK",
  };
  const mandiriUrl = String(
    get(user, "endpoint") || process.env.MANDIRI_TOKEN_URL
  );

  const resp = await axios.post(
    mandiriUrl,
    { grantType: "client_credentials" },
    {
      headers,
      timeout: 15000,
    }
  );
  return resp.data;
}
