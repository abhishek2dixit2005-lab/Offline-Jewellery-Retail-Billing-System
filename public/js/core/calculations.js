/**
 * DEMO BILLING SOFTWARE
 * Core Calculation Engine
 * Version: 1.0.0
 */

import { APP_LIMITS, CATEGORIES, PAYMENT_STATUS, PAYMENT_MODES } from "../config/shop-config.js";

// ==========================================
// CONSTANTS
// ==========================================

export const MAX_AMOUNT_PAISE = APP_LIMITS.maxBillAmountPaise;

export const MAX_QUANTITY_MILLI = APP_LIMITS.maxQuantity * 1000;

// ==========================================
// SAFE INTEGER VALIDATION
// ==========================================

export function assertSafeInteger(value, field = "Value", min = 0, max = Number.MAX_SAFE_INTEGER) {
    if (!Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error(`${field} is invalid`);
    }

    return value;
}

// ==========================================
// DECIMAL TO SCALED INTEGER
// ==========================================

export function decimalToScaledInteger(value, decimalPlaces = 2) {
    assertSafeInteger(decimalPlaces, "Decimal places", 0, 6);

    if (typeof value !== "string" && typeof value !== "number") {
        throw new Error("Invalid numeric value");
    }

    const input = String(value).trim();

    if (!/^\d+(\.\d+)?$/.test(input)) {
        throw new Error("Invalid decimal number");
    }

    const [whole, fraction = ""] = input.split(".");

    if (fraction.length > decimalPlaces) {
        throw new Error(`Maximum ${decimalPlaces} decimal places allowed`);
    }

    const multiplier = 10n ** BigInt(decimalPlaces);

    const fractionValue = BigInt(fraction.padEnd(decimalPlaces, "0") || "0");

    const result = BigInt(whole) * multiplier + fractionValue;

    if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error("Numeric value is too large");
    }

    return Number(result);
}

// ==========================================
// RUPEES TO PAISE
// ==========================================

export function rupeesToPaise(value) {
    const result = decimalToScaledInteger(value, 2);

    return assertSafeInteger(result, "Amount", 0, MAX_AMOUNT_PAISE);
}

// ==========================================
// PAISE TO RUPEES
// ==========================================

export function paiseToRupees(value) {
    assertSafeInteger(value, "Amount");

    return value / 100;
}

// ==========================================
// QUANTITY CONVERSION
// ==========================================

export function quantityToMilli(value) {
    const result = decimalToScaledInteger(value, 3);

    return assertSafeInteger(result, "Quantity", 1, MAX_QUANTITY_MILLI);
}

export function milliToQuantity(value) {
    assertSafeInteger(value, "Quantity", 0, MAX_QUANTITY_MILLI);

    return value / 1000;
}

// ==========================================
// ROUND MULTIPLICATION SAFELY
// ==========================================

export function calculateBaseAmount(quantityMilli, ratePaise) {
    assertSafeInteger(quantityMilli, "Quantity", 1, MAX_QUANTITY_MILLI);

    assertSafeInteger(ratePaise, "Rate", 0, MAX_AMOUNT_PAISE);

    const amount = (BigInt(quantityMilli) * BigInt(ratePaise) + 500n) / 1000n;

    if (amount > BigInt(MAX_AMOUNT_PAISE)) {
        throw new Error("Item amount exceeds allowed limit");
    }

    return Number(amount);
}

// ==========================================
// PAYMENT STATUS
// ==========================================

export function getPaymentStatus(totalPaise, paidPaise) {
    assertSafeInteger(totalPaise, "Total amount", 1, MAX_AMOUNT_PAISE);

    assertSafeInteger(paidPaise, "Paid amount", 0, totalPaise);

    if (paidPaise === totalPaise) {
        return PAYMENT_STATUS.PAID;
    }

    if (paidPaise === 0) {
        return PAYMENT_STATUS.UNPAID;
    }

    return PAYMENT_STATUS.PARTIAL;
}

// ==========================================
// PAYMENT MODE
// ==========================================

export function getPaymentMode(cashPaise, upiPaise) {
    assertSafeInteger(cashPaise, "Cash amount");
    assertSafeInteger(upiPaise, "UPI amount");

    if (cashPaise > 0 && upiPaise > 0) {
        return PAYMENT_MODES.MIXED;
    }

    if (cashPaise > 0) {
        return PAYMENT_MODES.CASH;
    }

    if (upiPaise > 0) {
        return PAYMENT_MODES.UPI;
    }

    return PAYMENT_MODES.CREDIT;
}

// ==========================================
// CALCULATE SINGLE BILL ITEM
// ==========================================

export function calculateItem(item) {
    if (!item || typeof item !== "object") {
        throw new Error("Invalid bill item");
    }

    const category = CATEGORIES.find((entry) => entry.id === item.category);

    if (!category) {
        throw new Error("Invalid item category");
    }

    const itemName = String(item.itemName ?? "").trim();

    if (!itemName || itemName.length > APP_LIMITS.maxItemNameLength) {
        throw new Error("Invalid item name");
    }

    if (!category.units.includes(item.unit)) {
        throw new Error("Invalid unit for selected category");
    }

    const jewellery = category.id !== "Utensils";
    const purity = String(item.purity ?? "").trim();
    const huid = String(item.huid ?? "")
        .trim()
        .toUpperCase();
    const allowed =
        category.id === "Gold"
            ? ["24K", "23K", "22K", "20K", "18K", "14K", "9K"]
            : ["999", "990", "970", "925", "900", "800"];
    if (purity && (!jewellery || !allowed.includes(purity))) throw Error("Invalid purity");
    if (huid && (!jewellery || !/^[A-Z0-9]{6}$/.test(huid)))
        throw Error("HUID must be six letters or digits");
    const hasWeight = item.grossWeight != null && String(item.grossWeight).trim() !== "";
    let grossWeightMilli = null,
        stoneWeightMilli = null,
        netWeightMilli = null;
    if (hasWeight) {
        if (!jewellery) throw Error("Jewellery weight fields are not allowed for utensils");
        grossWeightMilli = quantityToMilli(item.grossWeight);
        stoneWeightMilli = assertSafeInteger(
            decimalToScaledInteger(item.stoneWeight || 0, 3),
            "Stone weight",
            0,
            grossWeightMilli - 1,
        );
        netWeightMilli = grossWeightMilli - stoneWeightMilli;
    } else if (Number(item.stoneWeight || 0) !== 0) throw Error("Enter gross weight first");
    // Weight fields are always grams; Tola uses 11.6638 grams, rounded to 0.001 tola.
    const weighted = hasWeight && ["Gram", "Kg", "Tola"].includes(item.unit);
    const quantityMilli = weighted
        ? assertSafeInteger(
              item.unit === "Gram"
                  ? netWeightMilli
                  : item.unit === "Kg"
                    ? Math.round(netWeightMilli / 1000)
                    : Math.round(netWeightMilli / 11.6638),
              "Net billing quantity",
              1,
              MAX_QUANTITY_MILLI,
          )
        : quantityToMilli(item.quantity);

    if (["Piece", "Pair", "Set"].includes(item.unit) && quantityMilli % 1000 !== 0) {
        throw new Error("Piece, Pair and Set require whole quantities");
    }

    const ratePaise = rupeesToPaise(item.rate);

    const makingChargesPaise = rupeesToPaise(item.makingCharges ?? 0);

    if (!category.makingChargesAllowed && makingChargesPaise > 0) {
        throw new Error("Making charges are not allowed for this category");
    }

    const baseAmountPaise = calculateBaseAmount(quantityMilli, ratePaise);

    const totalPaise = baseAmountPaise + makingChargesPaise;

    assertSafeInteger(totalPaise, "Item total", 0, MAX_AMOUNT_PAISE);

    return {
        category: category.id,
        itemName,
        unit: item.unit,
        quantityMilli,
        purity,
        huid,
        grossWeightMilli,
        stoneWeightMilli,
        netWeightMilli,
        ratePaise,
        baseAmountPaise,
        makingChargesPaise,
        totalPaise,
    };
}

// ==========================================
// CALCULATE COMPLETE BILL
// ==========================================

export function calculateBill({ items, discount = 0, cash = 0, upi = 0 } = {}) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("At least one bill item is required");
    }

    if (items.length > APP_LIMITS.maxItemsPerBill) {
        throw new Error("Maximum item limit exceeded");
    }

    const calculatedItems = items.map((item, index) => ({
        lineNumber: index + 1,
        ...calculateItem(item),
    }));

    const subtotalPaise = calculatedItems.reduce((sum, item) => sum + item.baseAmountPaise, 0);

    const makingChargesPaise = calculatedItems.reduce(
        (sum, item) => sum + item.makingChargesPaise,
        0,
    );

    const grossAmountPaise = subtotalPaise + makingChargesPaise;

    assertSafeInteger(grossAmountPaise, "Gross amount", 1, MAX_AMOUNT_PAISE);

    const discountPaise = rupeesToPaise(discount);

    if (discountPaise >= grossAmountPaise) {
        throw new Error("Discount must be less than gross amount");
    }

    const totalPaise = grossAmountPaise - discountPaise;

    const cashPaise = rupeesToPaise(cash);

    const upiPaise = rupeesToPaise(upi);

    const paidPaise = cashPaise + upiPaise;

    if (paidPaise > totalPaise) {
        throw new Error("Received amount cannot exceed bill total");
    }

    const balancePaise = totalPaise - paidPaise;

    return {
        items: calculatedItems,
        itemCount: calculatedItems.length,
        subtotalPaise,
        makingChargesPaise,
        grossAmountPaise,
        discountPaise,
        totalPaise,
        cashPaise,
        upiPaise,
        paidPaise,
        balancePaise,

        paymentStatus: getPaymentStatus(totalPaise, paidPaise),

        paymentMode: getPaymentMode(cashPaise, upiPaise),
    };
}

// ==========================================
// CALCULATE LATER UDHAR PAYMENT
// ==========================================

export function calculateUdharPayment({
    totalPaise,
    previousCashPaise,
    previousUpiPaise,
    cash = 0,
    upi = 0,
} = {}) {
    assertSafeInteger(totalPaise, "Bill total", 1, MAX_AMOUNT_PAISE);

    assertSafeInteger(previousCashPaise, "Previous cash", 0, totalPaise);

    assertSafeInteger(previousUpiPaise, "Previous UPI", 0, totalPaise);

    const previousPaidPaise = previousCashPaise + previousUpiPaise;

    if (previousPaidPaise > totalPaise) {
        throw new Error("Existing payment record is invalid");
    }

    const balanceBeforePaise = totalPaise - previousPaidPaise;

    if (balanceBeforePaise === 0) {
        throw new Error("Bill is already fully paid");
    }

    const cashPaise = rupeesToPaise(cash);

    const upiPaise = rupeesToPaise(upi);

    const amountPaise = cashPaise + upiPaise;

    if (amountPaise <= 0) {
        throw new Error("Payment amount must be greater than zero");
    }

    if (amountPaise > balanceBeforePaise) {
        throw new Error("Payment cannot exceed pending balance");
    }

    const cashPaidPaise = previousCashPaise + cashPaise;

    const upiPaidPaise = previousUpiPaise + upiPaise;

    const paidPaise = cashPaidPaise + upiPaidPaise;

    const balanceAfterPaise = totalPaise - paidPaise;

    return {
        cashPaise,
        upiPaise,
        amountPaise,
        balanceBeforePaise,
        balanceAfterPaise,
        cashPaidPaise,
        upiPaidPaise,
        paidPaise,

        paymentStatus: getPaymentStatus(totalPaise, paidPaise),

        paymentMode: getPaymentMode(cashPaise, upiPaise),
    };
}
