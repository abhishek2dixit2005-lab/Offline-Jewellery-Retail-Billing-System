/**
 * DEMO BILLING SOFTWARE
 * Application Settings Service
 */

import { getDatabase, withTransaction } from "../database/connection.js";

import { validateText, normalizePhone } from "../../public/js/core/validation.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// GET SINGLE SETTING
// ==========================================

export function getSetting(key, db = getDatabase()) {
    const row = db
        .prepare(
            `
        SELECT value
        FROM settings
        WHERE key = ?
    `,
        )
        .get(key);

    if (!row) {
        throw new AppError("Setting not found", 404);
    }

    return JSON.parse(row.value);
}

// ==========================================
// GET ALL SETTINGS
// ==========================================

export function getAllSettings(db = getDatabase()) {
    const rows = db
        .prepare(
            `
        SELECT key, value
        FROM settings
        ORDER BY key
    `,
        )
        .all();

    return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]));
}

// ==========================================
// SAVE SETTING
// ==========================================

function saveSetting(key, value, db) {
    db.prepare(
        `
        INSERT INTO settings (
            key,
            value
        )
        VALUES (?, ?)

        ON CONFLICT(key)

        DO UPDATE SET
            value = excluded.value,
            updated_at = CURRENT_TIMESTAMP
    `,
    ).run(key, JSON.stringify(value));

    return value;
}

// ==========================================
// UPDATE SHOP DETAILS
// ==========================================

export function updateShopSettings(input, db = getDatabase()) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new AppError("Invalid shop settings");
    }

    return withTransaction((connection) => {
        const existing = getSetting("shop", connection);

        const updated = { ...existing };

        const fields = [
            ["name", "Shop name", 150, true],
            ["shortName", "Short name", 40, true],
            ["hindiName", "Hindi shop name", 150, true],
            ["owner", "Owner name", 100, true],
            ["address", "Shop address", 250, true],
            ["receiptFooter", "Receipt footer", 200, false],
            ["receiptFooterHindi", "Hindi footer", 200, false],
        ];

        for (const [key, label, maxLength, required] of fields) {
            if (!Object.hasOwn(input, key)) {
                continue;
            }

            const validation = validateText(input[key], label, maxLength, required);

            if (!validation.valid) {
                throw new AppError(validation.errors.join("; "));
            }

            updated[key] = validation.data;
        }

        if (Object.hasOwn(input, "phone")) {
            let phone;

            try {
                phone = normalizePhone(input.phone);
            } catch (error) {
                throw new AppError(error.message);
            }

            if (!phone) {
                throw new AppError("Shop mobile number is required");
            }

            updated.phone = `+91 ${phone}`;
            updated.phoneLink = `+91${phone}`;
        }

        if (Object.hasOwn(input, "secondaryPhone")) {
            try {
                const phone = normalizePhone(input.secondaryPhone);
                updated.secondaryPhone = phone ? `+91 ${phone}` : "";
            } catch (error) {
                throw new AppError(error.message);
            }
        }

        // GST is disabled for the current application.

        updated.gstEnabled = false;
        updated.gstin = "";

        return saveSetting("shop", updated, connection);
    }, db);
}
