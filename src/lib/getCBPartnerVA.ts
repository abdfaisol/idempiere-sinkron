import { dbQueryClient } from "./dbQueryClient";
import lo from "./lodash";

export async function getCBPartnerVA({
  virtualAccountNo,
  dbName,
}: {
  virtualAccountNo: string;
  dbName: string;
}) {
  // const rows = await dbQueryClient({
  //   name: dbName,
  //   query: `SELECT C_BPartner_ID, Name from C_BP_BankAccount where VirtualAccountNo = ${virtualAccountNo} and IsActive='Y'
  //   LEFT JOIN C_BPartner ON C_BPartner.C_BPartner_ID = C_BP_BankAccount.C_BPartner_ID
  //   LIMIT 1`,
  // });
  const rows = await dbQueryClient({
    name: dbName,
    query: `SELECT C_BPartner_ID, Name from C_BPartner where C_BPartner_ID = 30298 and IsActive='Y' 
    LIMIT 1`,
  });
  return lo.get(rows, "[0].c_bpartner_id", null)
    ? {
        c_bpartner_id: lo.get(rows, "[0].c_bpartner_id", null),
        name: lo.get(rows, "[0].name", null),
      }
    : null;
}
