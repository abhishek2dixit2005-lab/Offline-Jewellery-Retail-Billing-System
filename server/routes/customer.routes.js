/**
 * DEMO BILLING SOFTWARE
 * Customer API Routes
 */

import { Router } from "express";

import {
    createCustomer,
    updateCustomer,
    listCustomers,
    getCustomerLedger,
} from "../services/customer.service.js";

import { AppError } from "../middleware/error.middleware.js";

const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/customers

router.get("/", (req, res) => {
    res.json({
        success: true,
        data: listCustomers(req.query),
    });
});

// GET /api/customers/:id

router.get("/:id", (req, res) => {
    res.json({
        success: true,
        data: getCustomerLedger(req.params.id),
    });
});

// POST /api/customers

router.post("/", (req, res) => {
    const customer = createCustomer(req.body);

    res.status(201).json({
        success: true,
        message: "Customer created successfully",
        data: customer,
    });
});

// PUT /api/customers/:id

router.put("/:id", (req, res) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new AppError("Invalid customer data");
    }

    const customer = updateCustomer(req.params.id, req.body);

    res.json({
        success: true,
        message: "Customer updated successfully",
        data: customer,
    });
});

export default router;
