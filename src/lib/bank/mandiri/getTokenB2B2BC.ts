import { get } from "lodash";
import { db } from "../../../db";
import axios from "axios";
export default async function ({ data }: { data: any }) {
  const user = await db.users.findFirst({
    where: {
      clientbank_id: data.clientbank_id,
    },
  });
  if (!user) throw new Error("User not found");
  const clientId = data.clientbank_id;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-CLIENT-KEY": clientId,
    "X-TIMESTAMP": data.timestamp,
    "X-SIGNATURE": data.signature,
  };
  const mandiriUrl = String(get(user, "endpoint") || process.env.PAYMENT_URL);

  const resp = await axios.post(
    mandiriUrl + "/api/v1.0/access-token/b2b2c",
    { grantType: "client_credentials" },
    {
      headers,
      timeout: 15000,
    }
  );
  await db.sessions.create({
    data: {
      user_id: user.user_id,
      token_hash: resp.data.accessToken,
      expires_at: new Date(
        new Date(resp.data.timestamp).getTime() +
          Number(resp.data.expiresIn || 900) * 1000
      ), // set expires_at berdasarkan expiresIn dari response
    },
  });
  return {
    ...resp.data,
    timestamp: data.timestamp,
  };
}
