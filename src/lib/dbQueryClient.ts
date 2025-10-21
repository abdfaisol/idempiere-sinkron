import db from "../db";
import { getPoolForDbId } from "./dbPools";

export async function dbQueryClient({
  name,
  query,
}: {
  name: string;
  query: string;
}) {
  const database = await db.database.findUnique({
    where: { name },
  });
  if (!database) throw new Error("Database not found");
  const pool = await getPoolForDbId(database.db_id);
  const result = await pool.query(query);
  return result.rows || [];
}
