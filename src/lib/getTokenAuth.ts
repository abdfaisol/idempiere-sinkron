export default async function (req: any) {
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
  return token;
}
