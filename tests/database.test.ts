import { describe, expect, it } from "vitest";
import { PdvDatabase } from "../server/database";

describe("PdvDatabase", () => {
  it("seeds initial categories, beverage catalog, and an open cash session", async () => {
    const db = await PdvDatabase.open(":memory:");
    try {
      const categories = db.listCategories();
      const products = db.listProducts();
      const cash = db.getCashSummary();

      expect(categories.length).toBeGreaterThanOrEqual(6);
      expect(products.length).toBeGreaterThanOrEqual(15);
      expect(cash.session).not.toBeNull();
      expect(cash.session?.status).toBe("open");
    } finally {
      db.close();
    }
  });

  it("deducts stock on sale, restores stock on cancel, and updates reports", async () => {
    const db = await PdvDatabase.open(":memory:");
    try {
      const heineken = db.getProductByBarcode("78936683");
      expect(heineken).not.toBeNull();
      const initialStock = heineken!.stock_qty;

      const sale = db.createSale({
        items: [{ product_id: heineken!.id, qty: 6, unit_price_cents: 1150 }],
        payment_method: "dinheiro",
        received_cents: 10000,
        mode: "normal",
      });

      expect(sale.total_cents).toBe(6900);
      expect(sale.change_cents).toBe(3100);
      expect(db.getProduct(heineken!.id)!.stock_qty).toBe(initialStock - 6);

      const cashAfterSale = db.getCashSummary();
      expect(cashAfterSale.by_payment.dinheiro).toBe(6900);
      expect(cashAfterSale.expected_cash_in_drawer_cents).toBe(20000 + 6900);

      const report = db.getReportSummary();
      expect(report.sales_count).toBe(1);
      expect(report.total_revenue_cents).toBe(6900);
      expect(report.total_items_sold).toBe(6);

      // Cancel sale and verify stock restoration
      const cancelled = db.cancelSale(sale.id);
      expect(cancelled.status).toBe("cancelled");
      expect(db.getProduct(heineken!.id)!.stock_qty).toBe(initialStock);

      const reportAfterCancel = db.getReportSummary();
      expect(reportAfterCancel.sales_count).toBe(0);
      expect(reportAfterCancel.cancelled_count).toBe(1);
    } finally {
      db.close();
    }
  });

  it("handles restock, loss, inventory count, and cash shift closing", async () => {
    const db = await PdvDatabase.open(":memory:");
    try {
      const coca = db.getProductByBarcode("7894900010015")!;
      const startStock = coca.stock_qty;

      const r1 = db.adjustStock({
        product_id: coca.id,
        type: "restock",
        qty: 24,
        reason: "Compra fornecedor",
      });
      expect(r1.product.stock_qty).toBe(startStock + 24);

      const r2 = db.adjustStock({
        product_id: coca.id,
        type: "loss",
        qty: 2,
        reason: "Lata amassada",
      });
      expect(r2.product.stock_qty).toBe(startStock + 22);

      const r3 = db.adjustStock({
        product_id: coca.id,
        type: "adjustment",
        qty: 50,
        reason: "Contagem física",
      });
      expect(r3.product.stock_qty).toBe(50);

      db.addCashMovement({ type: "suprimento", amount_cents: 5000, reason: "Moedas" });
      db.addCashMovement({ type: "sangria", amount_cents: 3000, reason: "Gelo" });
      const { session: closed } = db.closeCashSession({
        closing_balance_cents: 22000,
        notes: "Tudo certo",
      });
      expect(closed.status).toBe("closed");
      expect(closed.expected_balance_cents).toBe(20000 + 5000 - 3000);
      expect(closed.closing_balance_cents).toBe(22000);
    } finally {
      db.close();
    }
  });
});
