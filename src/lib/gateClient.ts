import { getUserFromToken } from "../middleware/auth";
import callGate from "./gate";

export async function callGateFromReq(
  req: any,
  opts: { client: string; action: string; data?: any }
) {
  // try to extract token from header or query
  const auth =
    req.header("Authorization") ||
    req.header("authorization") ||
    req.header("x-access-token") ||
    req.query?.access_token;
  if (!auth) throw new Error("missing token");
  const token = auth.startsWith("Bearer ")
    ? auth.slice("Bearer ".length).trim()
    : String(auth);
  const u = await getUserFromToken(token);
  if (!u) throw new Error("invalid token");
  return callGate({
    client: opts.client,
    action: opts.action,
    user: u.user,
    session: u.session,
    data: opts.data,
  });
}

export default callGateFromReq;
