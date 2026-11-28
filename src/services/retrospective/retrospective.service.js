import RetrospectiveRepository from "../../repositories/retrospective.repository.js";
import { retrospectiveCache } from "../../utils/memory-cache.js";

const RETROSPECTIVE_PERIOD = {
  year: 2026,
  start: new Date("2026-01-01T00:00:00.000Z"),
  end: new Date("2026-12-31T23:59:59.999Z"),
};

class RetrospectiveService {
  constructor(retrospectiveRepository = new RetrospectiveRepository(), cache = retrospectiveCache) {
    this.retrospectiveRepository = retrospectiveRepository;
    this.cache = cache;
  }

  async getRetrospective({ userId, accountId, userName }) {
    const cacheKey = `retrospective:${RETROSPECTIVE_PERIOD.year}:${userId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const [sentAgg, receivedAgg, transferDates, orderDates, largestPurchase] = await Promise.all([
      this.retrospectiveRepository.getSentTransfersAggregate(accountId, RETROSPECTIVE_PERIOD),
      this.retrospectiveRepository.getReceivedTransfersAggregate(accountId, RETROSPECTIVE_PERIOD),
      this.retrospectiveRepository.getTransferActivityDates(accountId, RETROSPECTIVE_PERIOD),
      this.retrospectiveRepository.getOrderActivityDates(userId, RETROSPECTIVE_PERIOD),
      this.retrospectiveRepository.getLargestPurchase(userId, RETROSPECTIVE_PERIOD),
    ]);

    const sentCount = sentAgg?._count?._all ?? 0;
    const receivedCount = receivedAgg?._count?._all ?? 0;
    const ordersCount = orderDates.length;
    const eventsCount = sentCount + receivedCount + ordersCount;

    const totalSent = this.#formatDecimal(sentAgg?._sum?.value);
    const totalReceived = this.#formatDecimal(receivedAgg?._sum?.value);

    const firstActivityAt = this.#getFirstActivityAt(transferDates, orderDates);
    const mostActiveMonth = this.#getMostActiveMonth(transferDates, orderDates);

    const payload = {
      period: {
        year: RETROSPECTIVE_PERIOD.year,
        start: RETROSPECTIVE_PERIOD.start.toISOString(),
        end: RETROSPECTIVE_PERIOD.end.toISOString(),
      },
      user: {
        id: userId,
        name: userName,
      },
      hasActivity: eventsCount > 0,
      pages: {
        overview: {
          firstActivityAt,
        },
        moneyMovement: {
          sent: {
            total: totalSent,
            count: sentCount,
          },
          received: {
            total: totalReceived,
            count: receivedCount,
          },
        },
        purchases: {
          largestPurchase: this.#formatLargestPurchase(largestPurchase),
        },
        highlights: {
          mostActiveMonth,
          totals: {
            totalSent,
            totalReceived,
            eventsCount,
          },
        },
      },
    };

    this.cache.set(cacheKey, payload);
    return payload;
  }

  #formatDecimal(value) {
    if (value === null || value === undefined) return "0.00";
    const numberValue = typeof value === "number" ? value : Number(value.toString());
    if (!Number.isFinite(numberValue)) return "0.00";
    return numberValue.toFixed(2);
  }

  #getFirstActivityAt(transferDates, orderDates) {
    let first = null;
    for (const item of [...transferDates, ...orderDates]) {
      const date = item?.createdAt ? new Date(item.createdAt) : null;
      if (!date || Number.isNaN(date.getTime())) continue;
      if (!first || date < first) first = date;
    }
    return first ? first.toISOString() : null;
  }

  #getMostActiveMonth(transferDates, orderDates) {
    const monthCounts = new Map();
    for (const item of [...transferDates, ...orderDates]) {
      const date = item?.createdAt ? new Date(item.createdAt) : null;
      if (!date || Number.isNaN(date.getTime())) continue;
      const month = date.getUTCMonth() + 1;
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
    }

    if (monthCounts.size === 0) return null;

    let mostActive = null;
    for (const [month, eventsCount] of monthCounts.entries()) {
      if (
        !mostActive ||
        eventsCount > mostActive.eventsCount ||
        (eventsCount === mostActive.eventsCount && month < mostActive.month)
      ) {
        mostActive = { month, eventsCount };
      }
    }

    return mostActive;
  }

  #formatLargestPurchase(order) {
    if (!order) return null;
    return {
      orderId: order.id,
      totalAmount: this.#formatDecimal(order.totalAmount),
      status: order.status,
      createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : new Date(order.createdAt).toISOString(),
      items: (order.orderItems ?? []).map((item) => ({
        id: item.id,
        productNameOrdered: item.productNameOrdered,
        quantity: item.quantity,
        unitPriceOrdered: this.#formatDecimal(item.unitPriceOrdered),
      })),
    };
  }
}

export default RetrospectiveService;
