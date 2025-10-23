import { get } from "lodash";
import { db } from "../../../db";
import { formatTimestamp } from "../../formatTimestamp";
import axios from "axios";
import { getParameter } from "../../getParameter";
export default async function ({ data }: { data: any }) {
  const user = await db.users.findFirst({
    where: {
      clientbank_id: data.clientbank_id,
    },
    include: { parameters: true },
  });
  if (!user) throw new Error("User not found");
  const clientId = data.clientbank_id;
  const timestamp = formatTimestamp();
  const headers: Record<string, any> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-CLIENT-KEY": clientId,
    "X-TIMESTAMP": timestamp,
    Private_Key: getParameter(user, "private_key") || "",
  };
  const mandiriUrl = String(get(user, "endpoint") || process.env.PAYMENT_URL);
  console.log({
    headers,
    url: `${mandiriUrl}/api/v1.0/utilities/signature-auth`,
  });
  const resp = await axios.post(
    `${mandiriUrl}/api/v1.0/utilities/signature-auth`,
    {},
    {
      headers,
      timeout: 15000,
    }
  );
  return {
    signature: get(resp, "data.signature"),
    timestamp: timestamp,
    clientId: clientId,
  };
}
