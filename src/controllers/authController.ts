import { Request, Response } from "express";
import prisma from "../prisma";
import { compare } from "bcryptjs";
import { hashToken } from "../middleware/auth";
import crypto from "crypto";

export class AuthController {
  async login(req: Request, res: Response) {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: "username and password required" });

    const user = await prisma.users.findFirst({ where: { username } });
    if (!user) return res.status(401).json({ error: "invalid credentials" });

    // If passwords are stored hashed, compare. If stored plaintext (not recommended), compare directly.
    const passwordMatches = user.password
      ? await compare(password, user.password)
      : password === user.password;

    if (!passwordMatches)
      return res.status(401).json({ error: "invalid credentials" });

    // Simple token (for demo). In production, issue JWT or opaque token and store session.
    // create opaque token
    const token = crypto.randomBytes(48).toString("hex");
    const tokenHash = hashToken(token);

    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30); // 30 days

    await prisma.sessions.create({
      data: {
        user_id: user.user_id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    });

    await prisma.auth_logs.create({
      data: {
        user_id: user.user_id,
        action: "login",
        status: "success",
        message: "user logged in",
        extra_json: { ip: req.ip },
      },
    });

    return res.json({ token, expiresAt });
  }

  async logout(req: Request, res: Response) {
    const auth = req.header("Authorization") || "";
    if (!auth.startsWith("Bearer "))
      return res.status(400).json({ error: "missing token" });
    const token = auth.slice("Bearer ".length).trim();
    const tokenHash = hashToken(token);

    const session = await prisma.sessions.findFirst({
      where: { token_hash: tokenHash, is_revoked: false },
    });
    if (!session) return res.status(400).json({ error: "invalid token" });

    await prisma.sessions.update({
      where: { session_id: session.session_id },
      data: { is_revoked: true },
    });

    await prisma.auth_logs.create({
      data: {
        user_id: session.user_id,
        action: "logout",
        status: "success",
        message: "user logged out",
      },
    });

    return res.json({ ok: true });
  }

  async me(req: Request, res: Response) {
    // expects authMiddleware to set req.user
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "not authenticated" });
    // hide password
    const { password, ...rest } = user;
    return res.json({ user: rest });
  }

  // Create a superadmin user without requiring prior authentication.
  // This endpoint should be used only once to bootstrap the system.
  async createSuperAdmin(req: Request, res: Response) {
    const { tenantCode, tenantName, bankCode, bankName, username, password } =
      req.body;
    if (
      !tenantCode ||
      !tenantName ||
      !bankCode ||
      !bankName ||
      !username ||
      !password
    ) {
      return res.status(400).json({
        error:
          "tenantCode, tenantName, bankCode, bankName, username and password are required",
      });
    }

    // create or find tenant
    const tenant = await prisma.tenants.upsert({
      where: { code: tenantCode },
      update: { name: tenantName },
      create: { code: tenantCode, name: tenantName },
    });

    const bank = await prisma.banks.upsert({
      where: { code: bankCode },
      update: { name: bankName },
      create: { code: bankCode, name: bankName },
    });

    // Hash password with bcryptjs
    const { hash } = await import("bcryptjs");
    const hashed = await hash(password, 10);

    const user = await prisma.users.create({
      data: {
        tenant_id: tenant.tenant_id,
        bank_id: bank.bank_id,
        username,
        clientbank_id: "superadmin-" + bankCode,
        password: hashed,
        is_active: true,
        extra_json: { role: "superadmin" },
      },
    });

    await prisma.activity_logs.create({
      data: {
        user_id: user.user_id,
        action: "create_superadmin",
        status: "success",
        message: "superadmin created",
        extra_json: { tenant: tenant.code, bank: bank.code },
      },
    });

    return res.status(201).json({ user_id: user.user_id });
  }
}
