import { get } from "lodash";
import db from "../db";
import { getPoolForDbId } from "./dbPools";

export async function dbQueryClient({
  name,
  query,
  action,
}: {
  name: string;
  query: string;
  action?: "first" | "all";
}) {
  const database = await db.database.findUnique({
    where: { name },
  });
  if (!database) throw new Error("Database not found");
  const pool = await getPoolForDbId(database.db_id);
  const result = await pool.query(query);
  if (action === "first") {
    return get(result, "rows[0]", null);
  }
  return get(result, "rows", []);
}
