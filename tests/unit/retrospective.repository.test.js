import { jest, describe, it, expect, beforeEach } from "@jest/globals";
import RetrospectiveRepository from "../../src/repositories/retrospective.repository.js";

describe("RetrospectiveRepository", () => {
  let prismaMock;
  let repository;
  const period = {
    start: new Date("2026-01-01T00:00:00.000Z"),
    end: new Date("2026-12-31T23:59:59.999Z"),
  };

  beforeEach(() => {
    prismaMock = {
      transfers: {
        aggregate: jest.fn(),
        findMany: jest.fn(),
      },
      orders: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
    };
    repository = new RetrospectiveRepository(prismaMock);
  });

  it("getSentTransfersAggregate should query by fromId and period", async () => {
    prismaMock.transfers.aggregate.mockResolvedValue({ _sum: { value: 10 }, _count: { _all: 1 } });

    await repository.getSentTransfersAggregate("acc-1", period);

    expect(prismaMock.transfers.aggregate).toHaveBeenCalledWith({
      where: {
        fromId: "acc-1",
        createdAt: { gte: period.start, lte: period.end },
      },
      _sum: { value: true },
      _count: { _all: true },
    });
  });

  it("getReceivedTransfersAggregate should query by toId and period", async () => {
    prismaMock.transfers.aggregate.mockResolvedValue({ _sum: { value: 20 }, _count: { _all: 2 } });

    await repository.getReceivedTransfersAggregate("acc-1", period);

    expect(prismaMock.transfers.aggregate).toHaveBeenCalledWith({
      where: {
        toId: "acc-1",
        createdAt: { gte: period.start, lte: period.end },
      },
      _sum: { value: true },
      _count: { _all: true },
    });
  });

  it("getTransferActivityDates should query OR fromId/toId with createdAt select", async () => {
    prismaMock.transfers.findMany.mockResolvedValue([]);

    await repository.getTransferActivityDates("acc-1", period);

    expect(prismaMock.transfers.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ fromId: "acc-1" }, { toId: "acc-1" }],
        createdAt: { gte: period.start, lte: period.end },
      },
      select: { createdAt: true },
    });
  });

  it("getOrderActivityDates should query by buyerId and period", async () => {
    prismaMock.orders.findMany.mockResolvedValue([]);

    await repository.getOrderActivityDates("user-1", period);

    expect(prismaMock.orders.findMany).toHaveBeenCalledWith({
      where: {
        buyerId: "user-1",
        createdAt: { gte: period.start, lte: period.end },
      },
      select: { createdAt: true },
    });
  });

  it("getLargestPurchase should query largest non-cancelled order with items", async () => {
    prismaMock.orders.findFirst.mockResolvedValue(null);

    await repository.getLargestPurchase("user-1", period);

    expect(prismaMock.orders.findFirst).toHaveBeenCalledWith({
      where: {
        buyerId: "user-1",
        createdAt: { gte: period.start, lte: period.end },
        status: { not: "cancelled" },
      },
      orderBy: { totalAmount: "desc" },
      select: {
        id: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        orderItems: {
          select: {
            id: true,
            productNameOrdered: true,
            quantity: true,
            unitPriceOrdered: true,
          },
        },
      },
    });
  });
});
