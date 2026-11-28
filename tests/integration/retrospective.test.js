import request from "supertest";
import express from "express";
import routes from "../../src/routes/index.js";
import { prisma } from "../setup/prisma.js";
import { generateJWT } from "../helper/auth-helper.js";
import { createUserWithAccount } from "../factories/user.factory.js";

describe("GET /retrospective", () => {
  describe("when user is not logged in", () => {
    it("should return 403", async () => {
      const app = express();
      routes(app);

      const res = await request(app).get("/retrospective");

      expect(res.statusCode).toBe(403);
    });
  });

  describe("when the user has no activity in 2026", () => {
    it("should return empty retrospective payload", async () => {
      const { user, account } = await createUserWithAccount(prisma, {
        user: { name: "Sem Atividade" },
        account: {},
      });
      const token = generateJWT(user, account.id);
      const app = express();
      routes(app);

      const res = await request(app)
        .get("/retrospective")
        .set("Authorization", `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({
        period: {
          year: 2026,
          start: "2026-01-01T00:00:00.000Z",
          end: "2026-12-31T23:59:59.999Z",
        },
        user: {
          id: user.id,
          name: "Sem Atividade",
        },
        hasActivity: false,
        pages: {
          overview: { firstActivityAt: null },
          moneyMovement: {
            sent: { total: "0.00", count: 0 },
            received: { total: "0.00", count: 0 },
          },
          purchases: { largestPurchase: null },
          highlights: {
            mostActiveMonth: null,
            totals: {
              totalSent: "0.00",
              totalReceived: "0.00",
              eventsCount: 0,
            },
          },
        },
      });
    });
  });

  describe("when the user has transfers and orders in 2026", () => {
    it("should return aggregated retrospective data", async () => {
      const { user: ana, account: anaAccount } = await createUserWithAccount(prisma, {
        user: { name: "Ana" },
        account: {},
      });
      const { account: bobAccount } = await createUserWithAccount(prisma, {
        user: { name: "Bob" },
        account: {},
      });
      const { user: seller } = await createUserWithAccount(prisma, {
        user: { name: "Seller", role: "seller" },
        account: {},
      });

      await prisma.transfers.create({
        data: {
          value: 100.5,
          fromId: anaAccount.id,
          toId: bobAccount.id,
          createdAt: new Date("2026-03-10T10:00:00.000Z"),
        },
      });
      await prisma.transfers.create({
        data: {
          value: 50,
          fromId: bobAccount.id,
          toId: anaAccount.id,
          createdAt: new Date("2026-08-15T12:00:00.000Z"),
        },
      });
      // Outside 2026 - should be ignored
      await prisma.transfers.create({
        data: {
          value: 999,
          fromId: anaAccount.id,
          toId: bobAccount.id,
          createdAt: new Date("2025-12-31T23:59:59.000Z"),
        },
      });

      const productA = await prisma.products.create({
        data: {
          name: "Produto A",
          description: "Descricao produto A",
          unitPrice: 30,
          stockQuantity: 10,
          sellerId: seller.id,
        },
      });
      const productB = await prisma.products.create({
        data: {
          name: "Produto B",
          description: "Descricao produto B",
          unitPrice: 20,
          stockQuantity: 10,
          sellerId: seller.id,
        },
      });
      const cheapProduct = await prisma.products.create({
        data: {
          name: "Produto Barato",
          description: "Descricao produto barato",
          unitPrice: 5,
          stockQuantity: 10,
          sellerId: seller.id,
        },
      });

      await prisma.orders.create({
        data: {
          buyerId: ana.id,
          status: "delivered",
          totalAmount: 80,
          createdAt: new Date("2026-08-20T09:00:00.000Z"),
          orderItems: {
            create: [
              {
                productId: productA.id,
                quantity: 2,
                unitPriceOrdered: 30,
                productNameOrdered: "Produto A",
              },
              {
                productId: productB.id,
                quantity: 1,
                unitPriceOrdered: 20,
                productNameOrdered: "Produto B",
              },
            ],
          },
        },
      });

      // Smaller non-cancelled order - should not be largest
      await prisma.orders.create({
        data: {
          buyerId: ana.id,
          status: "paid",
          totalAmount: 20,
          createdAt: new Date("2026-02-01T09:00:00.000Z"),
          orderItems: {
            create: [
              {
                productId: cheapProduct.id,
                quantity: 4,
                unitPriceOrdered: 5,
                productNameOrdered: "Produto Barato",
              },
            ],
          },
        },
      });

      // Cancelled larger order - should be ignored for largest purchase
      await prisma.orders.create({
        data: {
          buyerId: ana.id,
          status: "cancelled",
          totalAmount: 500,
          createdAt: new Date("2026-09-01T09:00:00.000Z"),
          orderItems: {
            create: [
              {
                productId: productA.id,
                quantity: 10,
                unitPriceOrdered: 50,
                productNameOrdered: "Produto A Caro",
              },
            ],
          },
        },
      });

      const token = generateJWT(ana, anaAccount.id);
      const app = express();
      routes(app);

      const res = await request(app)
        .get("/retrospective")
        .set("Authorization", `Bearer ${token}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.period).toEqual({
        year: 2026,
        start: "2026-01-01T00:00:00.000Z",
        end: "2026-12-31T23:59:59.999Z",
      });
      expect(res.body.user).toEqual({ id: ana.id, name: "Ana" });
      expect(res.body.hasActivity).toBe(true);
      expect(res.body.pages.overview.firstActivityAt).toBe("2026-02-01T09:00:00.000Z");
      expect(res.body.pages.moneyMovement).toEqual({
        sent: { total: "100.50", count: 1 },
        received: { total: "50.00", count: 1 },
      });
      expect(res.body.pages.purchases.largestPurchase).toMatchObject({
        totalAmount: "80.00",
        status: "delivered",
        createdAt: "2026-08-20T09:00:00.000Z",
      });
      expect(res.body.pages.purchases.largestPurchase.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            productNameOrdered: "Produto A",
            quantity: 2,
            unitPriceOrdered: "30.00",
          }),
          expect.objectContaining({
            productNameOrdered: "Produto B",
            quantity: 1,
            unitPriceOrdered: "20.00",
          }),
        ]),
      );
      expect(res.body.pages.purchases.largestPurchase.items).toHaveLength(2);
      expect(res.body.pages.highlights.mostActiveMonth).toEqual({
        month: 8,
        eventsCount: 2,
      });
      expect(res.body.pages.highlights.totals).toEqual({
        totalSent: "100.50",
        totalReceived: "50.00",
        eventsCount: 5, // 1 sent + 1 received + 3 orders in 2026
      });
    });
  });
});
