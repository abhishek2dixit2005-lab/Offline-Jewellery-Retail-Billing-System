/**
 * DEMO BILLING SOFTWARE
 * First Admin Setup
 */

import readline from "node:readline/promises";

import { stdin as input, stdout as output } from "node:process";

import { getDatabase, closeDatabase } from "../server/database/connection.js";

import { initializeDatabase } from "../server/database/initialize.js";

import {
    createAdmin,
    normalizeUsername,
    validatePassword,
} from "../server/services/auth.service.js";

// ==========================================
// HIDDEN PASSWORD INPUT
// ==========================================

function readHiddenPassword(prompt) {
    return new Promise((resolve, reject) => {
        if (!input.isTTY) {
            reject(new Error("Run this command in an interactive terminal"));

            return;
        }

        let password = "";

        const previousRawMode = Boolean(input.isRaw);

        output.write(prompt);

        input.setRawMode(true);

        input.resume();

        input.setEncoding("utf8");

        function cleanup() {
            input.removeListener("data", onData);

            input.setRawMode(previousRawMode);

            input.pause();

            output.write("\n");
        }

        function onData(chunk) {
            for (const character of chunk) {
                if (character === "\u0003") {
                    cleanup();

                    reject(new Error("Setup cancelled"));

                    return;
                }

                if (character === "\r" || character === "\n") {
                    cleanup();

                    resolve(password);

                    return;
                }

                if (character === "\u007f" || character === "\b") {
                    password = Array.from(password).slice(0, -1).join("");

                    continue;
                }

                if (character >= " " && character <= "~" && password.length < 128) {
                    password += character;
                }
            }
        }

        input.on("data", onData);
    });
}

// ==========================================
// MAIN ADMIN SETUP
// ==========================================

async function main() {
    console.log("");

    console.log("==========================================");

    console.log(" DEMO BILLING - ADMIN ACCOUNT SETUP");

    console.log("==========================================");

    console.log("");

    const db = getDatabase();

    initializeDatabase(db);

    const existing = db
        .prepare(
            `
        SELECT id, username, full_name
        FROM admins
        LIMIT 1
    `,
        )
        .get();

    if (existing) {
        console.log("An admin account already exists.");

        console.log(`Username: ${existing.username}`);

        console.log("No account was changed.");

        return;
    }

    const rl = readline.createInterface({
        input,
        output,
    });

    let fullName;

    let username;

    try {
        fullName = (await rl.question("Admin full name: ")).trim();

        username = normalizeUsername(await rl.question("Username: "));
    } finally {
        rl.close();
    }

    console.log("");

    console.log("Use a strong password of at least 12 characters.");

    console.log("Password characters will not be displayed.");

    console.log("");

    const password = await readHiddenPassword("Password: ");

    validatePassword(password);

    const confirmation = await readHiddenPassword("Confirm password: ");

    if (password !== confirmation) {
        throw new Error("Passwords do not match");
    }

    const admin = await createAdmin(
        {
            fullName,
            username,
            password,
        },
        db,
    );

    console.log("");

    console.log("==========================================");

    console.log(" ADMIN ACCOUNT CREATED SUCCESSFULLY");

    console.log("==========================================");

    console.log(`Name: ${admin.fullName}`);

    console.log(`Username: ${admin.username}`);

    console.log("");

    console.log("Your password has been securely hashed.");

    console.log("You can now login to Demo Billing.");
}

try {
    await main();
} catch (error) {
    console.error("[SETUP ERROR]", error.message);

    process.exitCode = 1;
} finally {
    closeDatabase();
}
