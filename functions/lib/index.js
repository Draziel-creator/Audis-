"use strict";
/**
 * AUDIS Cloud Functions - MIGRATED TO CLOUDFLARE WORKER
 *
 * All payment, escrow, and webhook operations are now handled by:
 * https://audis-pawapay.jokajoko141.workers.dev/
 *
 * Endpoints:
 * - /createPayment
 * - /webhook
 * - /confirmDelivery
 * - /refund
 *
 * This file is kept minimal so Firebase stays on the free Spark plan.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.backendInfo = void 0;
exports.backendInfo = {
    paymentBackend: "https://audis-pawapay.jokajoko141.workers.dev",
    migratedAt: "2026-11-02",
    status: "active"
};
//# sourceMappingURL=index.js.map