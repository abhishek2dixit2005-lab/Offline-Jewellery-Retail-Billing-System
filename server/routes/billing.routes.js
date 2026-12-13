/**
 * DEMO BILLING SOFTWARE
 * Billing API Routes
 */

import { Router } from "express";

import {
    createBill,
    getBillById,
    listBills,
    getNextBillNumber,
    cancelBill,
} from "../services/billing.service.js";

import { AppError } from "../middleware/error.middleware.js";

const router = Router();

// Defense in depth.
// Part 6 authentication middleware sets req.admin.

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/bills/next-number

router.get("/next-number", (req, res) => {
    res.json({
        success: true,
        data: getNextBillNumber(req.query.date),
    });
});

// GET /api/bills

router.get("/", (req, res) => {
    res.json({
        success: true,
        data: listBills(req.query),
    });
});

// GET /api/bills/:id

router.get("/:id", (req, res) => {
    res.json({
        success: true,
        data: getBillById(req.params.id),
    });
});

// POST /api/bills

router.post("/", (req, res) => {
    const result = createBill(req.body, req.admin.id);

    res.status(result.duplicate ? 200 : 201).json({
        success: true,

        message: result.duplicate ? "Bill already saved" : "Bill saved successfully",

        data: result,
    });
});

// POST /api/bills/:id/cancel

router.post("/:id/cancel", (req, res) => {
    const bill = cancelBill(req.params.id, req.body?.reason, req.admin.id);

    res.json({
        success: true,
        message: "Bill cancelled successfully",
        data: bill,
    });
});

export default router;
