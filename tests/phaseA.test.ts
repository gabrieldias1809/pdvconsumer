import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PdvDatabase } from "../server/database";
import { startLocalServer } from "../server/httpServer";

describe("Fase A — Pagamento Misto, PIN de Gerente, Backup/Restauração e SSE", () => {
  it("supports split/mixed payments with cash change and accurate cash/report totals", async () => {
    const db = await PdvDatabase.open(":memory:");
    try {
      const heineken = db.getProductByBarcode("78936683")!; // R$ 12,00 (1200)
      const sale = db.createSale({
        items: [{ product_id: heineken.id, qty: 5 }], // R$ 60,00 (6000)
        payment_method: "misto",
        payments: [
          { payment_method: "pix", amount_cents: 3500 },
          { payment_method: "dinheiro", amount_cents: 3000 }, // R$ 5,00 de troco
        ],
      });

      expect(sale.payment_method).toBe("misto");
      expect(sale.total_cents).toBe(6000);
      expect(sale.received_cents).toBe(6500);
      expect(sale.change_cents).toBe(500);
      expect(sale.payments).toHaveLength(2);

      const pixPart = sale.payments.find((p) => p.payment_method === "pix")!;
      const cashPart = sale.payments.find((p) => p.payment_method === "dinheiro")!;
      expect(pixPart.amount_cents).toBe(3500);
      expect(cashPart.amount_cents).toBe(2500);

      const cashSummary = db.getCashSummary();
      expect(cashSummary.by_payment.pix).toBe(3500);
      expect(cashSummary.by_payment.dinheiro).toBe(2500);
      expect(cashSummary.expected_cash_in_drawer_cents).toBe(20000 + 2500);

      const report = db.getReportSummary();
      expect(report.by_payment.pix.total_cents).toBe(3500);
      expect(report.by_payment.dinheiro.total_cents).toBe(2500);
      expect(report.total_revenue_cents).toBe(6000);
    } finally {
      db.close();
    }
  });

  it("enforces manager PIN on protected routes and broadcasts SSE events on mutations", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "balcao-phase-a-"));
    const dbPath = path.join(tmpDir, "test.db");
    const backupDir = path.join(tmpDir, "my-backups");

    const handle = await startLocalServer({
      dbPath,
      port: 0,
      host: "127.0.0.1",
    });

    try {
      const base = `http://127.0.0.1:${handle.port}`;

      // Configure backup dir and manager PIN (1234)
      const cfgRes = await fetch(`${base}/api/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backup_dir: backupDir,
          new_manager_pin: "1234",
          require_pin_cancel_sale: true,
          require_pin_stock_adjust: true,
        }),
      });
      expect(cfgRes.status).toBe(200);
      const cfg = (await cfgRes.json()) as { has_manager_pin: boolean; backup_dir: string };
      expect(cfg.has_manager_pin).toBe(true);
      expect(cfg.backup_dir).toBe(backupDir);

      // Connect SSE listener and wait for a real-time sync frame when creating a sale
      const sseController = new AbortController();
      const sseRes = await fetch(`${base}/api/events`, {
        signal: sseController.signal,
      });
      expect(sseRes.status).toBe(200);
      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();

      // Read initial connected event
      const firstChunk = await reader.read();
      expect(decoder.decode(firstChunk.value)).toContain("connected");

      // Create a sale (sales do NOT require PIN)
      const products = (await (await fetch(`${base}/api/products`)).json()) as Array<{
        id: number;
        stock_qty: number;
      }>;
      const target = products[0];
      const saleRes = await fetch(`${base}/api/sales`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ product_id: target.id, qty: 1 }],
          payment_method: "pix",
        }),
      });
      expect(saleRes.status).toBe(201);
      const sale = (await saleRes.json()) as { id: number };

      // Confirm SSE broadcast received
      const syncChunk = await reader.read();
      const syncText = decoder.decode(syncChunk.value);
      expect(syncText).toContain('"type":"sync"');
      expect(syncText).toContain('"topic":"sale"');
      sseController.abort();

      // Cancel sale WITHOUT PIN -> 403 MANAGER_PIN_REQUIRED
      const deniedRes = await fetch(`${base}/api/sales/${sale.id}/cancel`, {
        method: "POST",
      });
      expect(deniedRes.status).toBe(403);
      const deniedBody = (await deniedRes.json()) as { code: string };
      expect(deniedBody.code).toBe("MANAGER_PIN_REQUIRED");

      // Cancel sale with WRONG PIN -> 403 MANAGER_PIN_INVALID
      const wrongPinRes = await fetch(`${base}/api/sales/${sale.id}/cancel`, {
        method: "POST",
        headers: { "x-manager-pin": "9999" },
      });
      expect(wrongPinRes.status).toBe(403);
      expect(((await wrongPinRes.json()) as { code: string }).code).toBe(
        "MANAGER_PIN_INVALID",
      );

      // Cancel sale with CORRECT PIN -> 200
      const okCancelRes = await fetch(`${base}/api/sales/${sale.id}/cancel`, {
        method: "POST",
        headers: { "x-manager-pin": "1234" },
      });
      expect(okCancelRes.status).toBe(200);

      // Create manual backup, mutate stock, then restore backup and confirm rollback
      const bkRes = await fetch(`${base}/api/backups/now`, { method: "POST" });
      expect(bkRes.status).toBe(201);
      const backupInfo = (await bkRes.json()) as { filename: string; fullPath: string };
      expect(fs.existsSync(backupInfo.fullPath)).toBe(true);

      const adjRes = await fetch(`${base}/api/stock/adjust`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-manager-pin": "1234",
        },
        body: JSON.stringify({
          product_id: target.id,
          type: "adjustment",
          qty: 999,
          reason: "Teste antes de restaurar",
        }),
      });
      expect(adjRes.status).toBe(201);

      // Reject corrupt restore file
      const badRestore = await fetch(`${base}/api/backups/restore`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-manager-pin": "1234",
        },
        body: JSON.stringify({ base64: Buffer.from("not-a-sqlite-db").toString("base64") }),
      });
      expect(badRestore.status).toBe(400);

      // Restore valid backup
      const restoreRes = await fetch(`${base}/api/backups/restore`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-manager-pin": "1234",
        },
        body: JSON.stringify({ filename: backupInfo.filename }),
      });
      expect(restoreRes.status).toBe(200);
      const restoreBody = (await restoreRes.json()) as {
        ok: boolean;
        safetyBackup: { filename: string } | null;
      };
      expect(restoreBody.ok).toBe(true);
      expect(restoreBody.safetyBackup).not.toBeNull();

      // Stock must be back to pre-adjustment value
      const afterRestoreProds = (await (
        await fetch(`${base}/api/products`)
      ).json()) as Array<{ id: number; stock_qty: number }>;
      expect(
        afterRestoreProds.find((p) => p.id === target.id)!.stock_qty,
      ).toBe(target.stock_qty);
    } finally {
      await handle.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
