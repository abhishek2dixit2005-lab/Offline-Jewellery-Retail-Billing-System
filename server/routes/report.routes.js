/**
 * DEMO BILLING SOFTWARE
 * Reports API Routes
 */

import { Router } from "express";

import { getDashboard, getSalesReport } from "../services/report.service.js";

import { AppError } from "../middleware/error.middleware.js";

const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/reports/dashboard

router.get("/dashboard", (req, res) => {
    res.json({
        success: true,
        data: getDashboard(),
    });
});

// GET /api/reports/sales

router.get("/sales", (req, res) => {
    res.json({
        success: true,
        data: getSalesReport(req.query),
    });
});

export default router;
