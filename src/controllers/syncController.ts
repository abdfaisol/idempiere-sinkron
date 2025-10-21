import { Request, Response } from "express";
import { getPoolForDbId } from "../lib/dbPools";
import db from "../db";

// Map a row from source DB to shape expected by Prisma rv_openitem model
function mapRowToRvOpenitem(row: any) {
  return {
    db_id: row.db_id || null,
    is_pay: row.is_pay,
    ad_org_id: row.ad_org_id,
    ad_client_id: row.ad_client_id,
    documentno: row.documentno,
    c_invoice_id: row.c_invoice_id,
    c_order_id: row.c_order_id,
    c_bpartner_id: row.c_bpartner_id,
    issotrx: row.issotrx,
    dateinvoiced: row.dateinvoiced,
    dateacct: row.dateacct,
    netdays: row.netdays,
    duedate: row.duedate,
    daysdue: row.daysdue,
    discountdate: row.discountdate,
    discountamt: row.discountamt,
    grandtotal: row.grandtotal,
    paidamt: row.paidamt,
    openamt: row.openamt,
    c_currency_id: row.c_currency_id,
    c_conversiontype_id: row.c_conversiontype_id,
    c_paymentterm_id: row.c_paymentterm_id,
    ispayschedulevalid: row.ispayschedulevalid,
    c_invoicepayschedule_id: row.c_invoicepayschedule_id,
    invoicecollectiontype: row.invoicecollectiontype,
    c_campaign_id: row.c_campaign_id,
    c_project_id: row.c_project_id,
    c_activity_id: row.c_activity_id,
    ad_orgtrx_id: row.ad_orgtrx_id,
    ad_user_id: row.ad_user_id,
    c_bpartner_location_id: row.c_bpartner_location_id,
    c_charge_id: row.c_charge_id,
    c_doctype_id: row.c_doctype_id,
    c_doctypetarget_id: row.c_doctypetarget_id,
    c_dunninglevel_id: row.c_dunninglevel_id,
    chargeamt: row.chargeamt,
    c_payment_id: row.c_payment_id,
    created: row.created,
    createdby: row.createdby,
    dateordered: row.dateordered,
    dateprinted: row.dateprinted,
    description: row.description,
    docaction: row.docaction,
    docstatus: row.docstatus,
    dunninggrace: row.dunninggrace,
    generateto: row.generateto,
    isactive: row.isactive,
    isapproved: row.isapproved,
    isdiscountprinted: row.isdiscountprinted,
    isindispute: row.isindispute,
    ispaid: row.ispaid,
    isprinted: row.isprinted,
    isselfservice: row.isselfservice,
    istaxincluded: row.istaxincluded,
    istransferred: row.istransferred,
    m_pricelist_id: row.m_pricelist_id,
    m_rma_id: row.m_rma_id,
    paymentrule: row.paymentrule,
    poreference: row.poreference,
    posted: row.posted,
    processedon: row.processedon,
    processing: row.processing,
    ref_invoice_id: row.ref_invoice_id,
    reversal_id: row.reversal_id,
    salesrep_id: row.salesrep_id,
    sendemail: row.sendemail,
    totallines: row.totallines,
    updated: row.updated,
    updatedby: row.updatedby,
    user1_id: row.user1_id,
    user2_id: row.user2_id,
    kodebp: row.kodebp,
    noorder: row.noorder,
    orderdesc: row.orderdesc,
  };
}

export default class SyncController {
  static async syncRvOpenitem(req: Request, res: Response) {
    try {
      const databases = await db.database.findMany({
        where: {
          name: {
            in: ["KIG PROD"],
          },
        },
      });
      // sinkron per db satu per satu (each database work is wrapped in a transaction)
      let totalInserted = 0;
      let totalUpdated = 0;
      for (const database of databases) {
        const pool = await getPoolForDbId(database.db_id);
        const q = "SELECT * FROM rv_openitem";
        const result = await pool.query(q);
        const rows = result.rows || [];
        const freshDB = await db.rv_openitem.count({
          where: { db_id: database.db_id },
        });
        // perform upserts in smaller transactions (per-batch) to avoid long-lived transactions
        const batchSize = 200;
        const transactions = [];
        for (let i = 0; i < rows.length; i += batchSize) {
          const batch = rows.slice(i, i + batchSize);
          const ops = batch.map((r: any) => mapRowToRvOpenitem(r));
          for (const op of ops) {
            if (freshDB === 0) {
              transactions.push(
                db.rv_openitem.create({
                  data: { ...op, db_id: database.db_id },
                })
              );
              totalInserted++;
            } else {
              const existing = await db.rv_openitem.findFirst({
                where: { c_invoice_id: op.c_invoice_id },
              });
              if (existing) {
                transactions.push(
                  db.rv_openitem.update({
                    where: { id: existing.id },
                    data: op,
                  })
                );
                totalUpdated++;
              } else {
                transactions.push(
                  db.rv_openitem.create({
                    data: { ...op, db_id: database.db_id },
                  })
                );
                totalInserted++;
              }
            }
          }
        }

        // cleanup: mark local records as not paid if they no longer exist in source
        if (freshDB > 0) {
          const existingIds = rows
            .map((r: any) => r.c_invoice_id)
            .filter((v: any) => v !== undefined && v !== null);
          if (existingIds.length > 0) {
            const toUpdate = await db.rv_openitem.findMany({
              where: {
                db_id: database.db_id,
                c_invoice_id: { notIn: existingIds },
              },
            });
            for (const item of toUpdate) {
              transactions.push(
                db.rv_openitem.update({
                  where: { id: item.id },
                  data: { is_pay: "N" },
                })
              );
            }
          }
        }
        if (transactions.length > 0) await db.$transaction(transactions);
      }

      return res.json({
        status: "success",
        inserted: totalInserted,
        updated: totalUpdated,
      });
    } catch (err) {
      console.error("syncRvOpenitem error", err);
      return res.status(500).json({
        error: "internal_error",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
