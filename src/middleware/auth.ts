import { Request, Response, NextFunction } from "express";
import prisma from "../prisma";
import crypto from "crypto";

export interface AuthRequest extends Request {
  user?: any;
  session?: any;
}

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const auth = req.header("Authorization") || "";
  if (!auth.startsWith("Bearer "))
    return res.status(401).json({ error: "missing token" });
  const token = auth.slice("Bearer ".length).trim();
  const tokenHash = hashToken(token);

  const session = await prisma.sessions.findFirst({
    where: { token_hash: tokenHash, is_revoked: false },
  });
  if (!session) return res.status(401).json({ error: "invalid token" });

  // check expiration if set
  if (session.expires_at) {
    const exp = new Date(session.expires_at);
    if (exp.getTime() < Date.now()) {
      return res.status(401).json({ error: "token_expired" });
    }
  }

  const user = await prisma.users.findUnique({
    where: { user_id: session.user_id },
  });
  if (!user) return res.status(401).json({ error: "invalid session user" });

  req.user = user;
  req.session = session;
  next();
}

// helper to resolve a user+session from a raw token string
export async function getUserFromToken(token: string) {
  if (!token) return null;
  const tokenHash = hashToken(
    token.startsWith("Bearer ") ? token.slice("Bearer ".length).trim() : token
  );
  const session = await prisma.sessions.findFirst({
    where: { token_hash: tokenHash, is_revoked: false },
  });
  if (!session) return null;
  const user = await prisma.users.findFirst({
    where: { user_id: session.user_id },
    include: { tenants: true, database: true, banks: true, parameters: true },
  });
  if (!user) return null;
  return { user, session } as {
    user: any;
    session: any;
  };
}
