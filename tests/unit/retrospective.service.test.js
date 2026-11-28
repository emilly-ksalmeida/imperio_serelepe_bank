import { jest, describe, it, expect, beforeEach } from "@jest/globals";
import RetrospectiveService from "../../src/services/retrospective/retrospective.service.js";

function makeCache() {
  const store = new Map();
  return {
    get: jest.fn((key) => store.get(key)),
    set: jest.fn((key, value) => store.set(key, value)),
    store,
  };
}

describe("RetrospectiveService", () => {
  let repository;
  let cache;
  let service;

  beforeEach(() => {
    repository = {
      getSentTransfersAggregate: jest.fn(),
      getReceivedTransfersAggregate: jest.fn(),
      getTransferActivityDates: jest.fn(),
      getOrderActivityDates: jest.fn(),
      getLargestPurchase: jest.fn(),
    };
    cache = makeCache();
    service = new RetrospectiveService(repository, cache);
  });

  it("should return cached payload and skip repository calls", async () => {
    const cachedPayload = { hasActivity: false, cached: true };
    cache.store.set("retrospective:2026:user-1", cachedPayload);

    const result = await service.getRetrospective({
      userId: "user-1",
      accountId: "acc-1",
      userName: "Ana",
    });

    expect(result).toBe(cachedPayload);
    expect(repository.getSentTransfersAggregate).not.toHaveBeenCalled();
    expect(repository.getReceivedTransfersAggregate).not.toHaveBeenCalled();
    expect(repository.getTransferActivityDates).not.toHaveBeenCalled();
    expect(repository.getOrderActivityDates).not.toHaveBeenCalled();
    expect(repository.getLargestPurchase).not.toHaveBeenCalled();
  });

  it("should build empty retrospective and cache it", async () => {
    repository.getSentTransfersAggregate.mockResolvedValue({ _sum: { value: null }, _count: { _all: 0 } });
    repository.getReceivedTransfersAggregate.mockResolvedValue({ _sum: { value: null }, _count: { _all: 0 } });
    repository.getTransferActivityDates.mockResolvedValue([]);
    repository.getOrderActivityDates.mockResolvedValue([]);
    repository.getLargestPurchase.mockResolvedValue(null);

    const result = await service.getRetrospective({
      userId: "user-1",
      accountId: "acc-1",
      userName: "Ana",
    });

    expect(result.hasActivity).toBe(false);
    expect(result.pages.overview.firstActivityAt).toBeNull();
    expect(result.pages.moneyMovement).toEqual({
      sent: { total: "0.00", count: 0 },
      received: { total: "0.00", count: 0 },
    });
    expect(result.pages.purchases.largestPurchase).toBeNull();
    expect(result.pages.highlights).toEqual({
      mostActiveMonth: null,
      totals: { totalSent: "0.00", totalReceived: "0.00", eventsCount: 0 },
    });
    expect(cache.set).toHaveBeenCalledWith("retrospective:2026:user-1", result);
  });

  it("should aggregate totals, first activity, most active month and largest purchase", async () => {
    repository.getSentTransfersAggregate.mockResolvedValue({ _sum: { value: "100.5" }, _count: { _all: 2 } });
    repository.getReceivedTransfersAggregate.mockResolvedValue({ _sum: { value: 50 }, _count: { _all: 1 } });
    repository.getTransferActivityDates.mockResolvedValue([
      { createdAt: new Date("2026-08-10T10:00:00.000Z") },
      { createdAt: new Date("2026-03-01T10:00:00.000Z") },
    ]);
    repository.getOrderActivityDates.mockResolvedValue([
      { createdAt: new Date("2026-08-15T10:00:00.000Z") },
      { createdAt: new Date("2026-01-02T10:00:00.000Z") },
    ]);
    repository.getLargestPurchase.mockResolvedValue({
      id: "order-1",
      status: "delivered",
      totalAmount: "80",
      createdAt: new Date("2026-08-15T10:00:00.000Z"),
      orderItems: [
        { id: "oi-1", productNameOrdered: "Produto A", quantity: 2, unitPriceOrdered: "30" },
      ],
    });

    const result = await service.getRetrospective({
      userId: "user-1",
      accountId: "acc-1",
      userName: "Ana",
    });

    expect(result.hasActivity).toBe(true);
    expect(result.pages.overview.firstActivityAt).toBe("2026-01-02T10:00:00.000Z");
    expect(result.pages.moneyMovement.sent).toEqual({ total: "100.50", count: 2 });
    expect(result.pages.moneyMovement.received).toEqual({ total: "50.00", count: 1 });
    expect(result.pages.purchases.largestPurchase).toEqual({
      orderId: "order-1",
      totalAmount: "80.00",
      status: "delivered",
      createdAt: "2026-08-15T10:00:00.000Z",
      items: [
        { id: "oi-1", productNameOrdered: "Produto A", quantity: 2, unitPriceOrdered: "30.00" },
      ],
    });
    expect(result.pages.highlights.mostActiveMonth).toEqual({ month: 8, eventsCount: 2 });
    expect(result.pages.highlights.totals).toEqual({
      totalSent: "100.50",
      totalReceived: "50.00",
      eventsCount: 5,
    });
  });

  it("should pick earliest month on tie for mostActiveMonth", async () => {
    repository.getSentTransfersAggregate.mockResolvedValue({ _sum: { value: 10 }, _count: { _all: 1 } });
    repository.getReceivedTransfersAggregate.mockResolvedValue({ _sum: { value: 10 }, _count: { _all: 1 } });
    repository.getTransferActivityDates.mockResolvedValue([
      { createdAt: new Date("2026-02-01T10:00:00.000Z") },
    ]);
    repository.getOrderActivityDates.mockResolvedValue([
      { createdAt: new Date("2026-05-01T10:00:00.000Z") },
    ]);
    repository.getLargestPurchase.mockResolvedValue(null);

    const result = await service.getRetrospective({
      userId: "u",
      accountId: "a",
      userName: "N",
    });

    expect(result.pages.highlights.mostActiveMonth).toEqual({ month: 2, eventsCount: 1 });
  });
});
