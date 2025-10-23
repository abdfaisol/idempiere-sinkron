import { get } from "lodash";
import { createSignature } from "../../../controllers/signController";
import { db } from "../../../db";
import { formatTimestamp } from "../../formatTimestamp";
import axios from "axios";
export default async function ({ data }: { data: any }) {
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
    },
    passphrase: get(user, "pharaphrase") as any,
    pattern: "{client_id}:{timestamp}",
  });
  if (!signature) throw new Error("Failed to create signature");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-CLIENT-KEY": clientId,
    "X-TIMESTAMP": timestamp,
    Private_Key: "Nf903NsWAgYS74EcHg7kLp1WjMTG4eYq3iQM+sHvTK8=",
  };
  const mandiriUrl = String(get(user, "endpoint") || process.env.PAYMENT_URL);

  const resp = await axios.post(
    `${mandiriUrl}/api/v1.0/utilities/signature-auth`,
    // { grantType: "client_credentials" },
    {
      headers,
      timeout: 15000,
    }
  );
  return get(resp, "data.signature");
}
