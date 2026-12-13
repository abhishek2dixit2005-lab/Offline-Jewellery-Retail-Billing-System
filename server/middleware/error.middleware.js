/**
 * DEMO BILLING SOFTWARE
 * Central Error Handling
 */

export class AppError extends Error {
    constructor(message, statusCode = 400) {
        super(message);

        this.name = "AppError";
        this.statusCode = statusCode;
    }
}

export function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        message: "Requested resource was not found",
    });
}

export function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
        });
    }

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON request",
        });
    }

    if (err.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Request is too large",
        });
    }

    if (/UNIQUE constraint failed/i.test(err.message)) {
        return res.status(409).json({
            success: false,
            message: "Duplicate record detected",
        });
    }

    if (/FOREIGN KEY constraint failed/i.test(err.message)) {
        return res.status(400).json({
            success: false,
            message: "Related record does not exist",
        });
    }

    if (/CHECK constraint failed/i.test(err.message)) {
        return res.status(400).json({
            success: false,
            message: "Data violates database rules",
        });
    }

    if (/database is locked/i.test(err.message)) {
        return res.status(503).json({
            success: false,
            message: "Database is busy. Please try again.",
        });
    }

    console.error("[SERVER ERROR]", err);

    return res.status(500).json({
        success: false,
        message: "An internal server error occurred",
    });
}
