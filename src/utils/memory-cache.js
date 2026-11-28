import { LRUCache } from "lru-cache";

export const retrospectiveCache = new LRUCache({
  max: 500,
  ttl: 48 * 60 * 60 * 1000,
  ttlAutopurge: true,
  updateAgeOnGet: false,
});
