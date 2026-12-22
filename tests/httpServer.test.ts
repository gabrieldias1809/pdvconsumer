import { describe, expect, it } from "vitest";
import { startLocalServer } from "../server/httpServer";

describe("Local HTTP API", () => {
  it("serves products, creates a sale, deducts stock, and cancels via REST", async () => {
    const handle = await startLocalServer({
      dbPath: ":memory:",
      port: 0,
      host: "127.0.0.1",
    });

    try {
      const base = `http://127.0.0.1:${handle.port}`;

      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);

      const prodRes = await fetch(`${base}/api/products`);
      const products = (await prodRes.json()) as Array<{
        id: number;
        stock_qty: number;
        price_cents: number;
      }>;
      expect(products.length).toBeGreaterThan(10);

      const target = products[0];
      const saleRes = await fetch(`${base}/api/sales`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ product_id: target.id, qty: 2 }],
          payment_method: "pix",
          mode: "instant",
        }),
      });
      expect(saleRes.status).toBe(201);
      const sale = (await saleRes.json()) as { id: number; total_cents: number };
      expect(sale.total_cents).toBe(target.price_cents * 2);

      const afterRes = await fetch(`${base}/api/products`);
      const afterProducts = (await afterRes.json()) as Array<{
        id: number;
        stock_qty: number;
      }>;
      const updated = afterProducts.find((p) => p.id === target.id)!;
      expect(updated.stock_qty).toBe(target.stock_qty - 2);

      const cancelRes = await fetch(`${base}/api/sales/${sale.id}/cancel`, {
        method: "POST",
      });
      expect(cancelRes.status).toBe(200);

      const restoredRes = await fetch(`${base}/api/products`);
      const restoredProducts = (await restoredRes.json()) as Array<{
        id: number;
        stock_qty: number;
      }>;
      expect(
        restoredProducts.find((p) => p.id === target.id)!.stock_qty,
      ).toBe(target.stock_qty);
    } finally {
      await handle.close();
    }
  });
});
