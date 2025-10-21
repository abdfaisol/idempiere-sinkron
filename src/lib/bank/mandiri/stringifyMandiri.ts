import { database, users } from "@prisma/client";
import crypto from "crypto";
export default async function ({
  user,
  session,
  data,
}: {
  user: users & { database?: database | null };
  session: any;
  data: any;
}) {
  function stableStringify(value: any): string {
    if (value === null) return "null";
    if (typeof value === "string") return JSON.stringify(value);
    if (typeof value === "number" || typeof value === "boolean")
      return String(value);
    if (Array.isArray(value)) {
      return `[` + value.map((v) => stableStringify(v)).join(",") + `]`;
    }
    if (typeof value === "object") {
      const keys = Object.keys(value).sort();
      return (
        "{" +
        keys
          .map(
            (k) => `${JSON.stringify(k)}:${stableStringify((value as any)[k])}`
          )
          .join(",") +
        "}"
      );
    }
    return JSON.stringify(value);
  }

  function sha256HexLower(input: string) {
    return crypto
      .createHash("sha256")
      .update(input, "utf8")
      .digest("hex")
      .toLowerCase();
  }
  const stringified = stableStringify(data);
  const hash = sha256HexLower(stringified);
  return hash;
}
