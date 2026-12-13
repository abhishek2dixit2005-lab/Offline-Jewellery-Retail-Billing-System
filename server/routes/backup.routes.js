/**
 * DEMO BILLING SOFTWARE
 * Backup API Routes
 */

import { Router } from "express";

import {
    createBackup,
    listBackups,
    getBackupPath,
    verifyBackup,
} from "../services/backup.service.js";

import { AppError } from "../middleware/error.middleware.js";

const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return next(new AppError("Authentication required", 401));
    }

    next();
});

// GET /api/backups

router.get("/", async (req, res) => {
    const backups = await listBackups();

    res.json({
        success: true,
        data: backups,
    });
});

// POST /api/backups

router.post("/", async (req, res) => {
    const result = await createBackup();

    res.status(201).json({
        success: true,
        message: "Database backup created successfully",
        data: result,
    });
});

router.get("/:filename/verify", async (req, res) => {
    res.json({ success: true, data: await verifyBackup(req.params.filename) });
});

// GET /api/backups/:filename

router.get("/:filename", async (req, res, next) => {
    const filePath = await getBackupPath(req.params.filename);

    res.setHeader("Cache-Control", "no-store");

    res.download(filePath, req.params.filename, (error) => {
        if (error) {
            next(error);
        }
    });
});

export default router;
