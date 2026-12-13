/**
 * DEMO BILLING SOFTWARE
 * Settings API Routes
 */

import { Router } from "express";

import { getAllSettings, updateShopSettings } from "../services/settings.service.js";

import { AppError } from "../middleware/error.middleware.js";

import { rateLimit } from "express-rate-limit";
import { resetBusinessData } from "../services/reset.service.js";
const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/settings

router.get("/", (req, res) => {
    res.json({
        success: true,
        data: getAllSettings(),
    });
});

// PUT /api/settings/shop

router.put("/shop", (req, res) => {
    const shop = updateShopSettings(req.body);

    res.json({
        success: true,
        message: "Shop settings updated successfully",
        data: shop,
    });
});

router.post(
    "/reset-business",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 5 }),
    async (req, res) => {
        const result = await resetBusinessData(req.body, req.admin.id);
        res.json({ success: true, data: result });
    },
);
export default router;
