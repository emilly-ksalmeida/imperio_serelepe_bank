import { prisma } from "../model/db.js";

class RetrospectiveRepository {
  constructor(repository = prisma) {
    this.repository = repository;
  }

  async getSentTransfersAggregate(accountId, period) {
    return this.repository.transfers.aggregate({
      where: {
        fromId: accountId,
        createdAt: {
          gte: period.start,
          lte: period.end,
        },
      },
      _sum: { value: true },
      _count: { _all: true },
    });
  }

  async getReceivedTransfersAggregate(accountId, period) {
    return this.repository.transfers.aggregate({
      where: {
        toId: accountId,
        createdAt: {
          gte: period.start,
          lte: period.end,
        },
      },
      _sum: { value: true },
      _count: { _all: true },
    });
  }

  async getTransferActivityDates(accountId, period) {
    return this.repository.transfers.findMany({
      where: {
        OR: [{ fromId: accountId }, { toId: accountId }],
        createdAt: {
          gte: period.start,
          lte: period.end,
        },
      },
      select: {
        createdAt: true,
      },
    });
  }

  async getOrderActivityDates(userId, period) {
    return this.repository.orders.findMany({
      where: {
        buyerId: userId,
        createdAt: {
          gte: period.start,
          lte: period.end,
        },
      },
      select: {
        createdAt: true,
      },
    });
  }

  async getLargestPurchase(userId, period) {
    return this.repository.orders.findFirst({
      where: {
        buyerId: userId,
        createdAt: {
          gte: period.start,
          lte: period.end,
        },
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
  }
}

export default RetrospectiveRepository;
