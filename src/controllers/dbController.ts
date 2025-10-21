import { Request, Response } from "express";
import prisma from "../prisma";
import { hash } from "bcryptjs";

type DbRequest = {
  table: string;
  action: string;
  data?: any;
};

export class DbController {
  async handle(req: Request, res: Response) {
    const body: DbRequest = req.body;
    if (!body || !body.table || !body.action)
      return res.status(400).json({ error: "table and action required" });

    const model = (prisma as any)[body.table];
    if (!model)
      return res.status(400).json({ error: `unknown table ${body.table}` });

    // Only allow safe actions
    const allowed = [
      "findFirst",
      "findMany",
      "findUnique",
      "create",
      "update",
      "delete",
      "upsert",
      "count",
    ];
    if (!allowed.includes(body.action))
      return res.status(400).json({ error: "action not allowed" });

    // Tables that require access checks
    const protectedTables = new Set([
      "tenants",
      "banks",
      "users",
      "access",
      "dashboards",
      "user_access",
      "parameters",
      "database",
    ]);
    // remove false if
    // If the request targets a protected table, enforce per-user access control.
    // if (false && protectedTables.has(body.table)) {
    //   // require authenticated user
    //   const authUser = (req as any).user;
    //   if (!authUser)
    //     return res
    //       .status(401)
    //       .json({ error: "authentication required for this table" });

    //   // find explicit access entries (primary: access table which contains read_only flag)
    //   const accessEntry = await prisma.access.findFirst({
    //     where: {
    //       user_id: authUser.user_id,
    //       access_type: body.table,
    //       is_active: true,
    //     },
    //   });
    //   const userAccessEntry = await prisma.user_access.findFirst({
    //     where: {
    //       user_id: authUser.user_id,
    //       access_type: body.table,
    //       is_active: true,
    //     },
    //   });

    //   if (!accessEntry && !userAccessEntry) {
    //     return res.status(403).json({ error: "no access to this resource" });
    //   }

    //   const readOnly = accessEntry ? !!accessEntry.read_only : false;

    //   // Determine if action is a CUD operation
    //   const isCud = ["create", "update", "delete", "upsert"].includes(
    //     body.action
    //   );
    //   if (readOnly && isCud) {
    //     return res
    //       .status(403)
    //       .json({ error: "insufficient permissions: read-only" });
    //   }
    // }

    try {
      // Special handling for creating users: hash password and ensure username unique
      if (body.table === "users" && body.action === "create") {
        const payload = body.data?.data || body.data || {};
        if (!payload.username || !payload.password) {
          return res.status(400).json({
            error: "username and password are required for users.create",
          });
        }

        // check unique username
        const existing = await prisma.users.findFirst({
          where: { username: payload.username },
        });
        if (existing)
          return res.status(409).json({ error: "username already exists" });

        const hashed = await hash(payload.password, 10);
        const createData = {
          ...payload,
          password: hashed,
        };

        // Ensure payload is nested under data if using Prisma create syntax
        const createArg = { data: createData };
        const result = await model.create(createArg);
        return res.status(201).json({ result });
      }

      // Special handling for updating users: hash password and check username uniqueness
      if (body.table === "users" && body.action === "update") {
        // Expecting Prisma update signature: { where: {...}, data: {...} }
        const where = body.data?.where;
        const data = body.data?.data || body.data;
        if (!where || !data)
          return res
            .status(400)
            .json({ error: "where and data are required for users.update" });

        // If username is being changed, ensure it's not taken by another user
        if (data.username) {
          const existing = await prisma.users.findFirst({
            where: { username: data.username },
          });
          if (
            existing &&
            existing.user_id !== where.user_id &&
            existing.user_id !== where.id &&
            existing.user_id !== where.userId
          ) {
            return res.status(409).json({ error: "username already exists" });
          }
        }

        // If password is provided, hash it
        if (data.password) {
          const hashed = await hash(data.password, 10);
          data.password = hashed;
        }

        const result = await model.update({ where, data });
        return res.json({ result });
      }

      const result = await model[body.action](body.data || {});
      return res.json({ result });
    } catch (err) {
      console.error("DB dispatch error", err);
      return res.status(500).json({
        error: "internal error",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
