/**
 * DEMO BILLING SOFTWARE
 * Secure Authentication Service
 */

import { randomBytes, scrypt, timingSafeEqual, createHash, createHmac } from "node:crypto";

import { promisify } from "node:util";

import { getDatabase, withTransaction } from "../database/connection.js";

import { SERVER_CONFIG } from "../config/server-config.js";

import { AppError } from "../middleware/error.middleware.js";

const scryptAsync = promisify(scrypt);

const PASSWORD_OPTIONS = {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
};

const DUMMY_SALT = randomBytes(32).toString("hex");

// ==========================================
// VALIDATE USERNAME
// ==========================================

export function normalizeUsername(username) {
    if (typeof username !== "string") {
        throw new AppError("Invalid username");
    }

    const normalized = username.trim().toLowerCase();

    if (!/^[a-z0-9_.-]{3,32}$/.test(normalized)) {
        throw new AppError("Username must contain 3 to 32 valid characters");
    }

    return normalized;
}

// ==========================================
// VALIDATE NEW PASSWORD
// ==========================================

export function validatePassword(password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
        throw new AppError("Password must contain 12 to 128 characters");
    }

    return password;
}

// ==========================================
// HASH PASSWORD
// ==========================================

export async function hashPassword(password) {
    validatePassword(password);

    const salt = randomBytes(32).toString("hex");

    const derivedKey = await scryptAsync(password, salt, 64, PASSWORD_OPTIONS);

    return {
        hash: derivedKey.toString("hex"),
        salt,
    };
}

// ==========================================
// VERIFY PASSWORD
// ==========================================

export async function verifyPassword(password, storedHash, storedSalt) {
    if (
        typeof password !== "string" ||
        password.length > 128 ||
        typeof storedHash !== "string" ||
        typeof storedSalt !== "string" ||
        !/^[a-f0-9]{128}$/i.test(storedHash) ||
        !/^[a-f0-9]{64}$/i.test(storedSalt)
    ) {
        return false;
    }

    const derivedKey = await scryptAsync(password, storedSalt, 64, PASSWORD_OPTIONS);

    const storedBuffer = Buffer.from(storedHash, "hex");

    return timingSafeEqual(derivedKey, storedBuffer);
}

// ==========================================
// HASH SESSION TOKEN
// ==========================================

export function hashSessionToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

// ==========================================
// GENERATE SESSION-BOUND CSRF TOKEN
// ==========================================

export function generateCsrfToken(sessionToken) {
    return createHmac("sha256", Buffer.from(sessionToken, "hex"))
        .update("mushkan-csrf-v1")
        .digest("hex");
}

// ==========================================
// VERIFY CSRF TOKEN
// ==========================================

export function verifyCsrfToken(sessionToken, suppliedToken) {
    if (typeof suppliedToken !== "string" || !/^[a-f0-9]{64}$/.test(suppliedToken)) {
        return false;
    }

    const expected = generateCsrfToken(sessionToken);

    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(suppliedToken, "hex"));
}

// ==========================================
// REMOVE EXPIRED SESSIONS
// ==========================================

export function cleanupExpiredSessions(db = getDatabase()) {
    return db
        .prepare(
            `
        DELETE FROM sessions
        WHERE expires_at <= ?
    `,
        )
        .run(Date.now());
}

// ==========================================
// CREATE FIRST ADMIN
// ==========================================

export async function createAdmin(input, db = getDatabase()) {
    const username = normalizeUsername(input.username);

    const fullName = String(input.fullName ?? "").trim();

    if (fullName.length < 2 || fullName.length > 100) {
        throw new AppError("Invalid admin name");
    }

    const passwordData = await hashPassword(input.password);

    return withTransaction((connection) => {
        const existing = connection
            .prepare(
                `
            SELECT COUNT(*) AS count
            FROM admins
        `,
            )
            .get();

        if (existing.count > 0) {
            throw new AppError("An admin account already exists", 409);
        }

        const result = connection
            .prepare(
                `
            INSERT INTO admins (
                username,
                full_name,
                password_hash,
                password_salt
            )
            VALUES (?, ?, ?, ?)
        `,
            )
            .run(username, fullName, passwordData.hash, passwordData.salt);

        return {
            id: Number(result.lastInsertRowid),
            username,
            fullName,
        };
    }, db);
}

// ==========================================
// LOGIN ADMIN
// ==========================================

export async function loginAdmin(input, db = getDatabase()) {
    const invalidCredentials = () => new AppError("Invalid username or password", 401);

    if (
        !input ||
        typeof input.username !== "string" ||
        typeof input.password !== "string" ||
        input.password.length > 128
    ) {
        throw invalidCredentials();
    }

    let username;

    try {
        username = normalizeUsername(input.username);
    } catch {
        throw invalidCredentials();
    }

    const admin = db
        .prepare(
            `
        SELECT *
        FROM admins
        WHERE username = ?
        AND is_active = 1
    `,
        )
        .get(username);

    // Perform dummy hashing for unknown usernames.

    if (!admin) {
        await scryptAsync(input.password, DUMMY_SALT, 64, PASSWORD_OPTIONS);

        throw invalidCredentials();
    }

    const passwordValid = await verifyPassword(
        input.password,
        admin.password_hash,
        admin.password_salt,
    );

    if (!passwordValid) {
        throw invalidCredentials();
    }

    return withTransaction((connection) => {
        const currentAdmin = connection
            .prepare(
                `
            SELECT *
            FROM admins
            WHERE id = ?
            AND is_active = 1
        `,
            )
            .get(admin.id);

        if (
            !currentAdmin ||
            currentAdmin.password_hash !== admin.password_hash ||
            currentAdmin.password_salt !== admin.password_salt
        ) {
            throw invalidCredentials();
        }

        cleanupExpiredSessions(connection);

        // Allow one active login session.

        connection
            .prepare(
                `
            DELETE FROM sessions
            WHERE admin_id = ?
        `,
            )
            .run(admin.id);

        const sessionToken = randomBytes(32).toString("hex");

        const tokenHash = hashSessionToken(sessionToken);

        const expiresAt = Date.now() + SERVER_CONFIG.SESSION_DURATION_MS;

        connection
            .prepare(
                `
            INSERT INTO sessions (
                admin_id,
                token_hash,
                expires_at
            )
            VALUES (?, ?, ?)
        `,
            )
            .run(admin.id, tokenHash, expiresAt);

        connection
            .prepare(
                `
            UPDATE admins
            SET
                last_login_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `,
            )
            .run(admin.id);

        return {
            admin: {
                id: admin.id,
                username: admin.username,
                fullName: admin.full_name,
            },

            sessionToken,

            csrfToken: generateCsrfToken(sessionToken),

            expiresAt,
        };
    }, db);
}

// ==========================================
// GET ACTIVE SESSION
// ==========================================

export function getSession(sessionToken, db = getDatabase()) {
    if (typeof sessionToken !== "string" || !/^[a-f0-9]{64}$/.test(sessionToken)) {
        return null;
    }

    const session = db
        .prepare(
            `
        SELECT
            s.id AS session_id,
            s.expires_at,
            a.id AS admin_id,
            a.username,
            a.full_name

        FROM sessions s

        JOIN admins a
            ON a.id = s.admin_id

        WHERE s.token_hash = ?
        AND s.expires_at > ?
        AND a.is_active = 1
    `,
        )
        .get(hashSessionToken(sessionToken), Date.now());

    if (!session) {
        return null;
    }

    return {
        sessionId: session.session_id,

        expiresAt: session.expires_at,

        admin: {
            id: session.admin_id,
            username: session.username,
            fullName: session.full_name,
        },

        csrfToken: generateCsrfToken(sessionToken),
    };
}

// ==========================================
// LOGOUT ADMIN
// ==========================================

export function logoutAdmin(sessionToken, db = getDatabase()) {
    if (typeof sessionToken !== "string" || !/^[a-f0-9]{64}$/.test(sessionToken)) {
        return;
    }

    db.prepare(
        `
        DELETE FROM sessions
        WHERE token_hash = ?
    `,
    ).run(hashSessionToken(sessionToken));
}
