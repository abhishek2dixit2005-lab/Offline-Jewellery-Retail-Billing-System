/**
 * DEMO BILLING SOFTWARE
 * Central Application Configuration
 * Version: 1.0.0
 */

// Shop information

export const SHOP_CONFIG = Object.freeze({
    name: "Demo Jewellers & Utensils",

    shortName: "DEMO",

    hindiName: "डेमो ज्वेलर्स एवं बर्तन भंडार",

    owner: "Demo Owner",

    address: "Sample Market, India",

    state: "Uttar Pradesh",

    country: "India",

    phone: "",
    secondaryPhone: "",

    phoneLink: "",

    gstEnabled: false,

    gstin: "",

    currency: "INR",

    currencySymbol: "₹",

    locale: "en-IN",

    timezone: "Asia/Kolkata",

    logoPath: "assets/images/logo.svg",

    receiptTitle: "CASH / CREDIT MEMO",

    receiptFooter: "Thank You! Visit Again.",

    receiptFooterHindi: "धन्यवाद! पुनः पधारें।",
});

// Billing categories

export const CATEGORIES = Object.freeze([
    Object.freeze({
        id: "Gold",

        label: "Gold",

        hindiLabel: "सोना",

        units: Object.freeze(["Gram", "Tola", "Piece", "Pair"]),

        makingChargesAllowed: true,
    }),

    Object.freeze({
        id: "Silver",

        label: "Silver",

        hindiLabel: "चाँदी",

        units: Object.freeze(["Gram", "Kg", "Tola", "Piece", "Pair"]),

        makingChargesAllowed: true,
    }),

    Object.freeze({
        id: "Utensils",

        label: "Utensils",

        hindiLabel: "बर्तन",

        units: Object.freeze(["Gram", "Kg", "Piece", "Set", "Pair"]),

        makingChargesAllowed: false,
    }),
]);

// Unit labels

export const UNIT_LABELS = Object.freeze({
    Gram: "gm",

    Kg: "kg",

    Tola: "tola",

    Piece: "pcs",

    Pair: "pair",

    Set: "set",
});

// Payment modes

export const PAYMENT_MODES = Object.freeze({
    CASH: "Cash",

    UPI: "UPI",

    MIXED: "Cash + UPI",

    CREDIT: "Udhar",
});

// Payment status

export const PAYMENT_STATUS = Object.freeze({
    PAID: "PAID",

    PARTIAL: "PARTIAL",

    UNPAID: "UNPAID",
});

// Bill status

export const BILL_STATUS = Object.freeze({
    ACTIVE: "ACTIVE",

    CANCELLED: "CANCELLED",
});

// Unique receipt number configuration

export const NUMBER_CONFIG = Object.freeze({
    billPrefix: "MJB",

    paymentPrefix: "MJP",

    sequenceLength: 6,

    financialYearStartMonth: 4,
});

// Receipt and print configuration

export const RECEIPT_CONFIG = Object.freeze({
    paperSize: "A4",

    orientation: "portrait",

    widthMM: 210,

    heightMM: 297,

    marginMM: 8,

    copies: Object.freeze([
        Object.freeze({
            id: "CUSTOMER",

            label: "CUSTOMER COPY",

            hindiLabel: "ग्राहक प्रति",
        }),

        Object.freeze({
            id: "SHOP",

            label: "SHOP COPY",

            hindiLabel: "दुकान प्रति",
        }),
    ]),

    monochrome: true,

    showCustomerSignature: true,

    showAuthorisedSignature: true,
});

// Application limits

export const APP_LIMITS = Object.freeze({
    maxItemsPerBill: 50,

    maxItemNameLength: 120,

    maxCustomerNameLength: 100,

    maxAddressLength: 250,

    maxRemarksLength: 500,

    maxQuantity: 100000,

    quantityDecimalPlaces: 3,

    moneyDecimalPlaces: 2,

    maxBillAmountPaise: 1000000000,

    historyPageSize: 25,

    recentBillsLimit: 5,
});

// Database tables

export const TABLES = Object.freeze({
    ADMINS: "admins",

    SESSIONS: "sessions",

    BILLS: "bills",

    BILL_ITEMS: "bill_items",

    CUSTOMERS: "customers",

    PAYMENTS: "payments",

    COUNTERS: "counters",

    SETTINGS: "settings",
});

// Application routes

export const ROUTES = Object.freeze({
    LOGIN: "index.html",

    DASHBOARD: "dashboard.html",

    BILLING: "billing.html",

    HISTORY: "history.html",

    CUSTOMERS: "customers.html",

    UDHAR: "udhar.html",

    REPORTS: "reports.html",

    SETTINGS: "settings.html",

    RECEIPT: "receipt.html",

    PAYMENT_RECEIPT: "payment-receipt.html",
});

// Application configuration

export const APP_CONFIG = Object.freeze({
    name: "Demo Billing Software",

    version: "1.0.0",

    language: "en",

    theme: "royal-navy-gold",

    inventoryEnabled: false,

    paymentGatewayEnabled: false,

    onlineRequiredForSaving: false,

    deploymentMode: "offline",

    apiBaseUrl: "/api",
});
