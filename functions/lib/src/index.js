"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.nowpaymentsWebhook = exports.initiatePawaPayPayout = exports.initiatePawaPayDeposit = exports.pawaPayRemboursements = exports.pawaPayPaiements = exports.pawaPayDepots = exports.pawaPayCaisses = exports.db = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const crypto = __importStar(require("crypto"));
// Initialize Firebase Admin once
if (!admin.apps.length) {
    admin.initializeApp();
}
// Target the primary AUDIS Firestore database
const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || "ai-studio-9574ae11-92a4-451f-8ba7-13cdfb8a4c94";
exports.db = (0, firestore_1.getFirestore)(DATABASE_ID);
const ADMIN_EMAIL = process.env.ADMIN_NOTIFICATION_EMAIL || "jokajoko141@gmail.com";
const PAWAPAY_API_KEY = process.env.PAWAPAY_API_KEY ||
    "eyJraWQiOiIxIiwiYWxnIjoiRVMyNTYifQ.eyJ0dCI6IkFBVCIsInN1YiI6IjMyNjA4IiwibWF2IjoiMSIsImV4cCI6MjEwOTA3NDc0MywiaWF0IjoxNzkzNDU1NTQzLCJwbSI6IkRBRixQQUYiLCJqdGkiOiJmOGIzZTkxMS05MDkxLTRiMDMtYThkYi1jMjYxYTRjNjlmYmEifQ.zhLv9Mk1GrH340cVqqE0iwGuj1q6FH_pZyVJLDAdC31e3U6wgNdt7nZr47in-U7rgH7da-Gk5NgJxZAHAr5ajw";
const PAWAPAY_BASE_URL = process.env.PAWAPAY_BASE_URL || "https://api.sandbox.pawapay.io";
/**
 * Format phone number to clean E.164 (without +)
 */
function cleanPhoneNumber(phone) {
    let cleaned = phone.replace(/[^0-9]/g, "");
    if (cleaned.startsWith("0")) {
        cleaned = "243" + cleaned.substring(1);
    }
    if (!cleaned.startsWith("243") && cleaned.length === 9) {
        cleaned = "243" + cleaned;
    }
    return cleaned;
}
/**
 * Auto-detect Mobile Money correspondent in DR Congo (COD)
 */
function detectDrcCorrespondent(phone) {
    const cleaned = cleanPhoneNumber(phone);
    // DR Congo Airtel: 24397, 24398, 24399
    if (/^243(97|98|99)/.test(cleaned)) {
        return "AIRTEL_OAPI_COD";
    }
    // DR Congo Vodacom: 24381, 24382, 24383
    if (/^243(81|82|83)/.test(cleaned)) {
        return "VODACOM_COD";
    }
    // DR Congo Orange: 24384, 24385, 24389
    if (/^243(84|85|89)/.test(cleaned)) {
        return "ORANGE_COD";
    }
    // DR Congo Africell: 24380
    if (/^243(80)/.test(cleaned)) {
        return "AFRICELL_COD";
    }
    return "AIRTEL_OAPI_COD";
}
/**
 * Strips all undefined properties from data before writing to Firestore.
 * Preserves FieldValue sentinels (serverTimestamp, etc.), Dates, and Timestamps.
 */
function cleanAdminData(obj) {
    if (obj === null || obj === undefined || typeof obj !== "object") {
        return obj;
    }
    if (obj instanceof firestore_1.FieldValue || obj instanceof Date || typeof obj.toMillis === "function") {
        return obj;
    }
    if (Array.isArray(obj)) {
        return obj.map((item) => cleanAdminData(item)).filter((item) => item !== undefined);
    }
    const clean = {};
    for (const [key, val] of Object.entries(obj)) {
        if (val !== undefined) {
            if (val !== null && typeof val === "object" && !(val instanceof firestore_1.FieldValue) && !(val instanceof Date) && typeof val.toMillis !== "function") {
                clean[key] = cleanAdminData(val);
            }
            else {
                clean[key] = val;
            }
        }
    }
    return clean;
}
/**
 * Generate a cryptographically secure 6-digit random code (100000 - 999999).
 */
function generateSecure6Digit() {
    return crypto.randomInt(100000, 1000000).toString();
}
/**
 * Check if a code is unique across all existing orders in the database.
 */
async function isCodeUniqueInDb(code) {
    try {
        const ordersRef = exports.db.collection("orders");
        const snapClient = await ordersRef.where("clientCode", "==", code).limit(1).get();
        if (!snapClient.empty)
            return false;
        const snapSeller = await ordersRef.where("sellerCode", "==", code).limit(1).get();
        if (!snapSeller.empty)
            return false;
        return true;
    }
    catch (error) {
        console.warn("[Uniqueness Check] Warning:", error);
        return true;
    }
}
/**
 * Generate two distinct, unique 6-digit codes for buyer and seller.
 */
async function generateUniqueCodes() {
    let clientCode = "";
    let sellerCode = "";
    let attempts = 0;
    while (attempts < 20) {
        attempts++;
        const cand1 = generateSecure6Digit();
        const cand2 = generateSecure6Digit();
        if (cand1 === cand2)
            continue;
        const [u1, u2] = await Promise.all([isCodeUniqueInDb(cand1), isCodeUniqueInDb(cand2)]);
        if (u1 && u2) {
            clientCode = cand1;
            sellerCode = cand2;
            break;
        }
    }
    if (!clientCode || !sellerCode) {
        clientCode = generateSecure6Digit();
        const offset = crypto.randomInt(100000, 899999);
        sellerCode = ((parseInt(clientCode, 10) + offset) % 900000 + 100000).toString();
    }
    return { clientCode, sellerCode };
}
/**
 * Send notification / store alert in Firestore for jokajoko141@gmail.com
 */
async function recordNotification(title, message, meta) {
    try {
        await exports.db.collection("notifications").add(cleanAdminData({
            targetEmail: ADMIN_EMAIL,
            title,
            message,
            meta: cleanAdminData(meta || {}),
            read: false,
            createdAt: firestore_1.FieldValue.serverTimestamp()
        }));
        console.log(`[ALERT to ${ADMIN_EMAIL}] ${title}: ${message}`);
    }
    catch (e) {
        console.error("[Notification Error]", e);
    }
}
/**
 * ============================================================================
 * 1. WEBHOOK PAWAPAY CAISSES (Customer Payments & Pro Subscriptions)
 * Dashboard URL: https://us-central1-audis-cd.cloudfunctions.net/pawaPayCaisses
 * Triggered when a customer completes payment via Mobile Money.
 * ============================================================================
 */
exports.pawaPayCaisses = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        const payload = req.body || {};
        console.log("[PawaPay Caisses Webhook] Received payload:", JSON.stringify(payload));
        const depositId = payload.depositId || payload.id;
        const status = (payload.status || "").toUpperCase();
        const amount = payload.amount;
        const currency = payload.currency || "USD";
        const customId = payload.customId || payload.orderId || payload.metadata?.orderId || "";
        const payerPhone = payload.payer?.address?.value || payload.payer?.msisdn || "";
        if (status === "COMPLETED" && customId) {
            // 1. Check if this is a PRO Account upgrade (customId starts with PRO_)
            if (customId.startsWith("PRO_") || payload.metadata?.type === "PRO_SUBSCRIPTION") {
                const userId = customId.replace("PRO_", "");
                console.log(`[PawaPay Pro Activation] Activating PRO status for user ${userId}`);
                // Update user profile in Firestore
                await exports.db.collection("users").doc(userId).set(cleanAdminData({
                    isPro: true,
                    proSince: firestore_1.FieldValue.serverTimestamp(),
                    proExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day active validity
                    proPlan: "PRO_MONTHLY",
                    proPaymentId: depositId || null,
                    proPaidAmount: amount || null,
                    proPaidCurrency: currency,
                    updatedAt: firestore_1.FieldValue.serverTimestamp()
                }), { merge: true });
                // Record pro subscription transaction
                if (depositId) {
                    await exports.db.collection("pro_subscriptions").doc(`sub_${depositId}`).set(cleanAdminData({
                        userId,
                        depositId,
                        amount: amount || null,
                        currency,
                        payerPhone: payerPhone || null,
                        status: "ACTIVE",
                        activatedAt: firestore_1.FieldValue.serverTimestamp(),
                        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
                    }), { merge: true });
                }
                await recordNotification("Abonnement PRO Activé !", `L'utilisateur ${userId} a souscrit au compte PRO AUDIS via PawaPay (${amount} ${currency}, Tél: ${payerPhone}). Statut Pro débloqué immédiatement.`, { depositId, userId, amount, currency, payerPhone, status });
                res.status(200).send("OK");
                return;
            }
            // 2. Normal Order Purchase Flow
            const orderId = customId;
            let orderDocRef = exports.db.collection("orders").doc(orderId);
            let orderSnap = await orderDocRef.get();
            if (!orderSnap.exists) {
                // Query by orderNumber or customId
                const qSnap = await exports.db.collection("orders").where("orderNumber", "==", orderId).limit(1).get();
                if (!qSnap.empty) {
                    orderDocRef = qSnap.docs[0].ref;
                    orderSnap = qSnap.docs[0];
                }
            }
            // Generate unique secret codes for double verification
            const { clientCode, sellerCode } = await generateUniqueCodes();
            const updateData = {
                paymentStatus: "paid",
                escrowStatus: "En attente de remise main en main",
                status: "pending_delivery",
                pawaPayDepositId: depositId || null,
                paidAmount: amount || null,
                paidCurrency: currency,
                payerPhone,
                clientCode,
                sellerCode,
                clientCodeAttempts: 0,
                sellerCodeAttempts: 0,
                isClientCodeLocked: false,
                isSellerCodeLocked: false,
                paidAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            };
            if (orderSnap.exists) {
                await orderDocRef.update(cleanAdminData(updateData));
            }
            else {
                await orderDocRef.set(cleanAdminData({
                    id: orderId,
                    orderNumber: orderId,
                    vaultData: null,
                    vaultUnlocked: false,
                    ...updateData,
                    createdAt: firestore_1.FieldValue.serverTimestamp()
                }), { merge: true });
            }
            await recordNotification("Paiement PawaPay Reçu (Caisses)", `Commande ${orderId} payée: ${amount} ${currency}. Fonds bloqués sous séquestre AUDIS. Code Client: ${clientCode}, Code Vendeur: ${sellerCode}`, { depositId, orderId, amount, currency, payerPhone, status });
        }
        else if (status === "FAILED" && customId) {
            if (!customId.startsWith("PRO_")) {
                const orderRef = exports.db.collection("orders").doc(customId);
                await orderRef.set(cleanAdminData({
                    paymentStatus: "failed",
                    escrowStatus: "Paiement échoué",
                    pawaPayFailureReason: payload.failureReason || "Transaction rejetée",
                    updatedAt: firestore_1.FieldValue.serverTimestamp()
                }), { merge: true });
            }
            await recordNotification("Échec Paiement PawaPay", `Échec de paiement PawaPay pour ${customId}. Raison: ${payload.failureReason || "Inconnue"}`, { depositId, customId, payload });
        }
        res.status(200).send("OK");
    }
    catch (error) {
        console.error("[PawaPay Caisses Error]:", error);
        res.status(200).send("OK");
    }
});
/**
 * ============================================================================
 * 2. WEBHOOK PAWAPAY DÉPÔTS (Merchant / Deposit Operations)
 * Dashboard URL: https://us-central1-audis-cd.cloudfunctions.net/pawaPayDepots
 * ============================================================================
 */
exports.pawaPayDepots = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        const payload = req.body || {};
        console.log("[PawaPay Dépôts Webhook] Received payload:", JSON.stringify(payload));
        const depositId = payload.depositId || payload.id;
        const status = (payload.status || "").toUpperCase();
        const amount = payload.amount;
        const currency = payload.currency || "USD";
        if (depositId) {
            await exports.db.collection("pawapay_deposits").doc(depositId).set(cleanAdminData({
                ...payload,
                receivedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
            if (status === "COMPLETED") {
                await recordNotification("Dépôt PawaPay Confirmé", `Dépôt ID ${depositId} complété avec succès pour un montant de ${amount} ${currency}.`, payload);
            }
        }
        res.status(200).send("OK");
    }
    catch (error) {
        console.error("[PawaPay Dépôts Error]:", error);
        res.status(200).send("OK");
    }
});
/**
 * ============================================================================
 * 3. WEBHOOK PAWAPAY PAIEMENTS (Seller Payouts / Virement Vendeur)
 * Dashboard URL: https://us-central1-audis-cd.cloudfunctions.net/pawaPayPaiements
 * Triggered when AUDIS completes payout to the seller's Mobile Money account.
 * ============================================================================
 */
exports.pawaPayPaiements = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        const payload = req.body || {};
        console.log("[PawaPay Paiements Webhook] Received payout payload:", JSON.stringify(payload));
        const payoutId = payload.payoutId || payload.id;
        const status = (payload.status || "").toUpperCase();
        const orderId = payload.customId || payload.orderId || payload.metadata?.orderId;
        const amount = payload.amount;
        if (status === "COMPLETED" && orderId) {
            let orderRef = exports.db.collection("orders").doc(orderId);
            const snap = await orderRef.get();
            if (!snap.exists) {
                const qSnap = await exports.db.collection("orders").where("orderNumber", "==", orderId).limit(1).get();
                if (!qSnap.empty) {
                    orderRef = qSnap.docs[0].ref;
                }
            }
            await orderRef.set(cleanAdminData({
                escrowStatus: "Libéré - Payé au vendeur",
                status: "released",
                payoutId: payoutId || null,
                payoutAmount: amount || null,
                paidOutAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
            await recordNotification("Paiement Vendeur Réussi (Libéré)", `Commande ${orderId}: Montant de ${amount || ""} libéré et viré au vendeur. Payout ID: ${payoutId}`, { payoutId, orderId, amount, status });
        }
        else if (payoutId) {
            await exports.db.collection("pawapay_payouts").doc(payoutId).set(cleanAdminData({
                ...payload,
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
        }
        res.status(200).send("OK");
    }
    catch (error) {
        console.error("[PawaPay Paiements Error]:", error);
        res.status(200).send("OK");
    }
});
/**
 * ============================================================================
 * 4. WEBHOOK PAWAPAY REMBOURSEMENTS (Refunds to Customer)
 * Dashboard URL: https://us-central1-audis-cd.cloudfunctions.net/pawaPayRemboursements
 * Triggered when a dispute or cancellation results in customer refund.
 * ============================================================================
 */
exports.pawaPayRemboursements = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        const payload = req.body || {};
        console.log("[PawaPay Remboursements Webhook] Received refund payload:", JSON.stringify(payload));
        const refundId = payload.refundId || payload.id;
        const status = (payload.status || "").toUpperCase();
        const orderId = payload.customId || payload.orderId || payload.metadata?.orderId;
        const amount = payload.amount;
        if (status === "COMPLETED" && orderId) {
            let orderRef = exports.db.collection("orders").doc(orderId);
            const snap = await orderRef.get();
            if (!snap.exists) {
                const qSnap = await exports.db.collection("orders").where("orderNumber", "==", orderId).limit(1).get();
                if (!qSnap.empty) {
                    orderRef = qSnap.docs[0].ref;
                }
            }
            await orderRef.set(cleanAdminData({
                escrowStatus: "Remboursé au client",
                status: "refunded",
                paymentStatus: "refunded",
                refundId: refundId || null,
                refundAmount: amount || null,
                refundedAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
            await recordNotification("Remboursement Client Exécuté", `Commande ${orderId}: Remboursement de ${amount || ""} exécuté vers le client. Refund ID: ${refundId}`, { refundId, orderId, amount, status });
        }
        else if (refundId) {
            await exports.db.collection("pawapay_refunds").doc(refundId).set(cleanAdminData({
                ...payload,
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
        }
        res.status(200).send("OK");
    }
    catch (error) {
        console.error("[PawaPay Remboursements Error]:", error);
        res.status(200).send("OK");
    }
});
/**
 * ============================================================================
 * 5. OUTGOING FUNCTION: INITIATE PAWAPAY DEPOSIT (Client Payment / Pro Upgrade)
 * URL: https://us-central1-audis-cd.cloudfunctions.net/initiatePawaPayDeposit
 * Called by frontend with { orderId, amount, phoneNumber, currency?, country?, correspondent? }
 * ============================================================================
 */
exports.initiatePawaPayDeposit = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        if (req.method === "OPTIONS") {
            res.status(204).send("");
            return;
        }
        const body = req.body || {};
        const { orderId, amount, phoneNumber, currency = "USD", country = "COD" } = body;
        if (!orderId || !amount || !phoneNumber) {
            res.status(400).json({
                error: "Paramètres manquants: orderId, amount et phoneNumber sont obligatoires."
            });
            return;
        }
        const depositId = crypto.randomUUID();
        const formattedPhone = cleanPhoneNumber(phoneNumber);
        const correspondent = body.correspondent || detectDrcCorrespondent(formattedPhone);
        const depositPayload = {
            depositId,
            amount: String(amount),
            currency,
            country,
            correspondent,
            payer: {
                type: "MSISDN",
                address: {
                    value: formattedPhone
                }
            },
            customerTimestamp: new Date().toISOString(),
            statementDescription: `AUDIS - ${orderId}`,
            metadata: [
                { fieldName: "orderId", fieldValue: orderId }
            ]
        };
        console.log(`[PawaPay Initiate Deposit] Calling PawaPay Sandbox:`, JSON.stringify(depositPayload));
        const pawaResponse = await fetch(`${PAWAPAY_BASE_URL}/deposits`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${PAWAPAY_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(depositPayload)
        });
        const responseText = await pawaResponse.text();
        let responseData = {};
        try {
            responseData = JSON.parse(responseText);
        }
        catch {
            responseData = { raw: responseText };
        }
        console.log(`[PawaPay Deposit Result HTTP ${pawaResponse.status}]:`, responseText);
        // Save initial transaction record in Firestore
        await exports.db.collection("pawapay_deposits").doc(depositId).set(cleanAdminData({
            depositId,
            orderId,
            amount: String(amount),
            currency,
            country,
            correspondent,
            payerPhone: formattedPhone,
            requestPayload: depositPayload,
            apiStatus: pawaResponse.status,
            apiResponse: responseData,
            status: pawaResponse.ok ? (responseData.status || "ACCEPTED") : "REJECTED",
            createdAt: firestore_1.FieldValue.serverTimestamp()
        }), { merge: true });
        if (!pawaResponse.ok) {
            res.status(pawaResponse.status).json({
                success: false,
                error: responseData.errorMessage || responseData.message || "Erreur de paiement PawaPay",
                data: responseData
            });
            return;
        }
        res.status(200).json({
            success: true,
            depositId,
            status: responseData.status || "ACCEPTED",
            data: responseData
        });
    }
    catch (error) {
        console.error("[Initiate PawaPay Deposit Error]:", error);
        res.status(500).json({
            success: false,
            error: error.message || "Erreur interne lors de l'initiation PawaPay"
        });
    }
});
/**
 * ============================================================================
 * 6. OUTGOING FUNCTION: INITIATE PAWAPAY PAYOUT (Seller Payout / Release Escrow)
 * URL: https://us-central1-audis-cd.cloudfunctions.net/initiatePawaPayPayout
 * Called when secret codes match and AUDIS transfers funds to seller Mobile Money
 * ============================================================================
 */
exports.initiatePawaPayPayout = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        if (req.method === "OPTIONS") {
            res.status(204).send("");
            return;
        }
        const body = req.body || {};
        const { orderId, sellerPhone, amount, currency = "USD", country = "COD" } = body;
        if (!orderId || !sellerPhone || !amount) {
            res.status(400).json({
                error: "Paramètres manquants: orderId, sellerPhone et amount sont obligatoires."
            });
            return;
        }
        const payoutId = crypto.randomUUID();
        const formattedPhone = cleanPhoneNumber(sellerPhone);
        const correspondent = body.correspondent || detectDrcCorrespondent(formattedPhone);
        const payoutPayload = {
            payoutId,
            amount: String(amount),
            currency,
            country,
            correspondent,
            recipient: {
                type: "MSISDN",
                address: {
                    value: formattedPhone
                }
            },
            customerTimestamp: new Date().toISOString(),
            statementDescription: `AUDIS Payout ${orderId}`,
            metadata: [
                { fieldName: "orderId", fieldValue: orderId }
            ]
        };
        console.log(`[PawaPay Initiate Payout] Calling PawaPay Sandbox:`, JSON.stringify(payoutPayload));
        const pawaResponse = await fetch(`${PAWAPAY_BASE_URL}/payouts`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${PAWAPAY_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payoutPayload)
        });
        const responseText = await pawaResponse.text();
        let responseData = {};
        try {
            responseData = JSON.parse(responseText);
        }
        catch {
            responseData = { raw: responseText };
        }
        console.log(`[PawaPay Payout Result HTTP ${pawaResponse.status}]:`, responseText);
        // Save payout tracking in Firestore
        await exports.db.collection("pawapay_payouts").doc(payoutId).set(cleanAdminData({
            payoutId,
            orderId,
            amount: String(amount),
            currency,
            country,
            correspondent,
            sellerPhone: formattedPhone,
            requestPayload: payoutPayload,
            apiStatus: pawaResponse.status,
            apiResponse: responseData,
            status: pawaResponse.ok ? (responseData.status || "ACCEPTED") : "REJECTED",
            createdAt: firestore_1.FieldValue.serverTimestamp()
        }), { merge: true });
        if (!pawaResponse.ok) {
            res.status(pawaResponse.status).json({
                success: false,
                error: responseData.errorMessage || responseData.message || "Erreur de virement PawaPay",
                data: responseData
            });
            return;
        }
        res.status(200).json({
            success: true,
            payoutId,
            status: responseData.status || "ACCEPTED",
            data: responseData
        });
    }
    catch (error) {
        console.error("[Initiate PawaPay Payout Error]:", error);
        res.status(500).json({
            success: false,
            error: error.message || "Erreur interne lors de l'initiation du virement PawaPay"
        });
    }
});
/**
 * ============================================================================
 * 7. WEBHOOK NOWPAYMENTS (Visa / Mastercard & Crypto IPN)
 * URL: https://us-central1-audis-cd.cloudfunctions.net/nowpaymentsWebhook
 * ============================================================================
 */
exports.nowpaymentsWebhook = (0, https_1.onRequest)({ region: "us-central1", cors: true }, async (req, res) => {
    try {
        const payload = req.body || {};
        console.log("[NOWPayments Webhook] Received payload:", JSON.stringify(payload));
        const paymentId = payload.payment_id;
        const paymentStatus = (payload.payment_status || "").toLowerCase();
        const orderId = payload.order_id || payload.order_description;
        const payAmount = payload.pay_amount;
        const payCurrency = payload.pay_currency;
        if ((paymentStatus === "finished" || paymentStatus === "confirmed") && orderId) {
            let orderRef = exports.db.collection("orders").doc(orderId);
            let orderSnap = await orderRef.get();
            if (!orderSnap.exists) {
                const qSnap = await exports.db.collection("orders").where("orderNumber", "==", orderId).limit(1).get();
                if (!qSnap.empty) {
                    orderRef = qSnap.docs[0].ref;
                    orderSnap = qSnap.docs[0];
                }
            }
            const existingData = orderSnap.exists ? orderSnap.data() : null;
            let clientCode = existingData?.clientCode;
            let sellerCode = existingData?.sellerCode;
            if (!clientCode || !sellerCode) {
                const generated = await generateUniqueCodes();
                clientCode = generated.clientCode;
                sellerCode = generated.sellerCode;
            }
            await orderRef.set(cleanAdminData({
                paymentStatus: "paid",
                escrowStatus: "En attente de remise main en main",
                status: "pending_delivery",
                nowPaymentsId: paymentId || null,
                paidAmount: payAmount || null,
                paidCurrency: payCurrency || null,
                clientCode,
                sellerCode,
                clientCodeAttempts: existingData?.clientCodeAttempts || 0,
                sellerCodeAttempts: existingData?.sellerCodeAttempts || 0,
                isClientCodeLocked: false,
                isSellerCodeLocked: false,
                paidAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp()
            }), { merge: true });
            await recordNotification("Paiement NOWPayments Confirmé", `Commande ${orderId} payée via Crypto/Carte: ${payAmount} ${payCurrency}. Code Client: ${clientCode}, Code Vendeur: ${sellerCode}`, { paymentId, orderId, payAmount, payCurrency, paymentStatus });
        }
        res.status(200).send("OK");
    }
    catch (error) {
        console.error("[NOWPayments Webhook Error]:", error);
        res.status(200).send("OK");
    }
});
//# sourceMappingURL=index.js.map