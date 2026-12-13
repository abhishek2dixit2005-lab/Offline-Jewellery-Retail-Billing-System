/**
 * DEMO BILLING SOFTWARE
 * Payment API Routes
 */

import { Router } from "express";

import {
    receivePayment,
    getPaymentById,
    listPendingUdhar,
    listUdharPayments,
    listTransactions,
} from "../services/payment.service.js";

import { AppError } from "../middleware/error.middleware.js";

const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/payments/pending

router.get("/pending", (req, res) => {
    res.json({
        success: true,
        data: listPendingUdhar(req.query),
    });
});

// GET /api/payments/:id

router.get("/history", (req, res) => {
    res.json({ success: true, data: listUdharPayments(req.query) });
});

router.get("/transactions", (req, res) =>
    res.json({ success: true, data: listTransactions(req.query) }),
);

router.get("/:id", (req, res) => {
    res.json({
        success: true,
        data: getPaymentById(req.params.id),
    });
});

// POST /api/payments

router.post("/", (req, res) => {
    const result = receivePayment(req.body, req.admin.id);

    res.status(result.duplicate ? 200 : 201).json({
        success: true,

        message: result.duplicate ? "Payment already recorded" : "Payment received successfully",

        data: result,
    });
});

export default router;
