
-- ================================================
-- DEMO BILLING SOFTWARE
-- SQLite Database Schema
-- Version: 1.0.0
-- ================================================


-- ================================================
-- 1. ADMINS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS admins (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    username TEXT NOT NULL COLLATE NOCASE UNIQUE,

    full_name TEXT NOT NULL,

    password_hash TEXT NOT NULL,

    password_salt TEXT NOT NULL,

    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

    last_login_at TEXT,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP

) STRICT;


-- ================================================
-- 2. SESSIONS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS sessions (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    admin_id INTEGER NOT NULL,

    token_hash TEXT NOT NULL UNIQUE,

    expires_at INTEGER NOT NULL,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (admin_id)
        REFERENCES admins(id)
        ON DELETE CASCADE

) STRICT;


-- ================================================
-- 3. CUSTOMERS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS customers (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    name TEXT NOT NULL
        CHECK (length(trim(name)) BETWEEN 1 AND 100),

    phone TEXT NOT NULL DEFAULT '',

    address TEXT NOT NULL DEFAULT '',

    notes TEXT NOT NULL DEFAULT '',

    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP

) STRICT;


-- ================================================
-- 4. BILLS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS bills (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    bill_number TEXT NOT NULL UNIQUE,

    request_id TEXT NOT NULL UNIQUE,

    financial_year TEXT NOT NULL,

    bill_date TEXT NOT NULL,

    customer_id INTEGER,

    customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',

    customer_phone TEXT NOT NULL DEFAULT '',

    customer_address TEXT NOT NULL DEFAULT '',

    shop_snapshot TEXT NOT NULL
        CHECK (json_valid(shop_snapshot)),

    subtotal_paise INTEGER NOT NULL
        CHECK (subtotal_paise >= 0),

    making_charges_paise INTEGER NOT NULL DEFAULT 0
        CHECK (making_charges_paise >= 0),

    discount_paise INTEGER NOT NULL DEFAULT 0
        CHECK (discount_paise >= 0),

    total_paise INTEGER NOT NULL
        CHECK (total_paise BETWEEN 1 AND 1000000000),

    initial_cash_paise INTEGER NOT NULL DEFAULT 0
        CHECK (initial_cash_paise >= 0),

    initial_upi_paise INTEGER NOT NULL DEFAULT 0
        CHECK (initial_upi_paise >= 0),

    cash_paid_paise INTEGER NOT NULL DEFAULT 0
        CHECK (cash_paid_paise >= initial_cash_paise),

    upi_paid_paise INTEGER NOT NULL DEFAULT 0
        CHECK (upi_paid_paise >= initial_upi_paise),

    initial_balance_paise INTEGER
        GENERATED ALWAYS AS (
            total_paise -
            initial_cash_paise -
            initial_upi_paise
        ) STORED,

    paid_paise INTEGER
        GENERATED ALWAYS AS (
            cash_paid_paise + upi_paid_paise
        ) STORED,

    balance_paise INTEGER
        GENERATED ALWAYS AS (
            total_paise -
            cash_paid_paise -
            upi_paid_paise
        ) STORED,

    payment_status TEXT
        GENERATED ALWAYS AS (
            CASE
                WHEN cash_paid_paise + upi_paid_paise = total_paise
                    THEN 'PAID'
                WHEN cash_paid_paise + upi_paid_paise = 0
                    THEN 'UNPAID'
                ELSE 'PARTIAL'
            END
        ) STORED,

    bill_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (bill_status IN ('ACTIVE', 'CANCELLED')),

    remarks TEXT NOT NULL DEFAULT '',

    cancellation_reason TEXT,

    cancelled_at TEXT,

    cancelled_by INTEGER,

    created_by INTEGER NOT NULL,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (
        total_paise =
        subtotal_paise +
        making_charges_paise -
        discount_paise
    ),

    CHECK (
        cash_paid_paise + upi_paid_paise <= total_paise
    ),

    CHECK (
        initial_balance_paise = 0
        OR customer_id IS NOT NULL
    ),

    CHECK (
        bill_status = 'ACTIVE'
        OR (
            cancelled_at IS NOT NULL
            AND cancelled_by IS NOT NULL
            AND length(trim(coalesce(cancellation_reason, ''))) > 0
        )
    ),

    FOREIGN KEY (customer_id)
        REFERENCES customers(id)
        ON DELETE RESTRICT,

    FOREIGN KEY (created_by)
        REFERENCES admins(id)
        ON DELETE RESTRICT,

    FOREIGN KEY (cancelled_by)
        REFERENCES admins(id)
        ON DELETE RESTRICT

) STRICT;


-- ================================================
-- 5. BILL ITEMS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS bill_items (
    purity TEXT NOT NULL DEFAULT '',
    gross_weight_milli INTEGER CHECK (gross_weight_milli IS NULL OR gross_weight_milli > 0),
    stone_weight_milli INTEGER CHECK (stone_weight_milli IS NULL OR stone_weight_milli >= 0),
    net_weight_milli INTEGER CHECK (net_weight_milli IS NULL OR net_weight_milli > 0),
    huid TEXT NOT NULL DEFAULT '',


    id INTEGER PRIMARY KEY AUTOINCREMENT,

    bill_id INTEGER NOT NULL,

    line_number INTEGER NOT NULL
        CHECK (line_number BETWEEN 1 AND 50),

    category TEXT NOT NULL
        CHECK (
            category IN ('Gold', 'Silver', 'Utensils')
        ),

    item_name TEXT NOT NULL
        CHECK (
            length(trim(item_name)) BETWEEN 1 AND 120
        ),

    quantity_milli INTEGER NOT NULL
        CHECK (
            quantity_milli BETWEEN 1 AND 100000000
        ),

    unit TEXT NOT NULL,

    rate_paise INTEGER NOT NULL
        CHECK (
            rate_paise BETWEEN 0 AND 1000000000
        ),

    base_amount_paise INTEGER NOT NULL
        CHECK (
            base_amount_paise BETWEEN 0 AND 1000000000
        ),

    making_charges_paise INTEGER NOT NULL DEFAULT 0
        CHECK (
            making_charges_paise BETWEEN 0 AND 1000000000
        ),

    total_paise INTEGER
        GENERATED ALWAYS AS (
            base_amount_paise + making_charges_paise
        ) STORED,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (bill_id, line_number),

    CHECK (
        base_amount_paise =
        (quantity_milli * rate_paise + 500) / 1000
    ),

    CHECK (
        total_paise <= 1000000000
    ),

    CHECK (
        (category = 'Gold'
            AND unit IN ('Gram', 'Tola', 'Piece', 'Pair'))
        OR
        (category = 'Silver'
            AND unit IN ('Gram', 'Kg', 'Tola', 'Piece', 'Pair'))
        OR
        (category = 'Utensils'
            AND unit IN ('Gram', 'Kg', 'Piece', 'Set', 'Pair'))
    ),

    CHECK (
        category != 'Utensils'
        OR making_charges_paise = 0
    ),

    CHECK (
        unit NOT IN ('Piece', 'Pair', 'Set')
        OR quantity_milli % 1000 = 0
    ),

    FOREIGN KEY (bill_id)
        REFERENCES bills(id)
        ON DELETE RESTRICT

) STRICT;


-- ================================================
-- 6. PAYMENTS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS payments (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    payment_number TEXT NOT NULL UNIQUE,

    request_id TEXT NOT NULL UNIQUE,

    bill_id INTEGER NOT NULL,

    financial_year TEXT NOT NULL,

    payment_date TEXT NOT NULL,

    payment_type TEXT NOT NULL
        CHECK (
            payment_type IN ('INITIAL', 'UDHAR')
        ),

    cash_paise INTEGER NOT NULL DEFAULT 0
        CHECK (cash_paise >= 0),

    upi_paise INTEGER NOT NULL DEFAULT 0
        CHECK (upi_paise >= 0),

    amount_paise INTEGER
        GENERATED ALWAYS AS (
            cash_paise + upi_paise
        ) STORED,

    balance_before_paise INTEGER NOT NULL
        CHECK (balance_before_paise >= 0),

    balance_after_paise INTEGER NOT NULL
        CHECK (balance_after_paise >= 0),

    upi_reference TEXT NOT NULL DEFAULT '',

    remarks TEXT NOT NULL DEFAULT '',

    received_by INTEGER NOT NULL,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK (
        amount_paise BETWEEN 1 AND 1000000000
    ),

    CHECK (
        balance_after_paise =
        balance_before_paise - amount_paise
    ),

    FOREIGN KEY (bill_id)
        REFERENCES bills(id)
        ON DELETE RESTRICT,

    FOREIGN KEY (received_by)
        REFERENCES admins(id)
        ON DELETE RESTRICT

) STRICT;


-- ================================================
-- 7. COUNTERS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS counters (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    counter_type TEXT NOT NULL
        CHECK (
            counter_type IN ('BILL', 'PAYMENT')
        ),

    financial_year TEXT NOT NULL,

    last_number INTEGER NOT NULL DEFAULT 0
        CHECK (
            last_number BETWEEN 0 AND 999999
        ),

    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (counter_type, financial_year)

) STRICT;


-- ================================================
-- 8. SETTINGS TABLE
-- ================================================

CREATE TABLE IF NOT EXISTS settings (

    key TEXT PRIMARY KEY NOT NULL,

    value TEXT NOT NULL
        CHECK (json_valid(value)),

    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP

) STRICT;


-- ================================================
-- 9. DATABASE INDEXES
-- ================================================

CREATE INDEX IF NOT EXISTS idx_sessions_admin
ON sessions(admin_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expiry
ON sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_customers_name
ON customers(name COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_customers_phone
ON customers(phone);

CREATE INDEX IF NOT EXISTS idx_bills_date
ON bills(bill_date);

CREATE INDEX IF NOT EXISTS idx_bills_customer
ON bills(customer_id);

CREATE INDEX IF NOT EXISTS idx_bills_status
ON bills(bill_status, payment_status);

CREATE INDEX IF NOT EXISTS idx_bills_financial_year
ON bills(financial_year);

CREATE INDEX IF NOT EXISTS idx_bill_items_category
ON bill_items(category);

CREATE INDEX IF NOT EXISTS idx_payments_bill
ON payments(bill_id);

CREATE INDEX IF NOT EXISTS idx_payments_date
ON payments(payment_date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_initial_payment
ON payments(bill_id)
WHERE payment_type = 'INITIAL';


-- ================================================
-- 10. CUSTOMER SUMMARY VIEW
-- ================================================

CREATE VIEW IF NOT EXISTS customer_summary AS

SELECT

    c.id,

    c.name,

    c.phone,

    c.address,

    c.is_active,

    COUNT(b.id) AS total_bills,

    COALESCE(
        SUM(b.total_paise), 0
    ) AS total_purchase_paise,

    COALESCE(
        SUM(b.paid_paise), 0
    ) AS total_paid_paise,

    COALESCE(
        SUM(b.balance_paise), 0
    ) AS total_due_paise

FROM customers c

LEFT JOIN bills b
    ON c.id = b.customer_id
    AND b.bill_status = 'ACTIVE'

GROUP BY c.id;


-- ================================================
-- 11. PENDING UDHAR VIEW
-- ================================================

CREATE VIEW IF NOT EXISTS pending_udhar AS

SELECT

    b.id,

    b.bill_number,

    b.bill_date,

    b.customer_id,

    b.customer_name,

    b.customer_phone,

    b.total_paise,

    b.paid_paise,

    b.balance_paise,

    b.payment_status

FROM bills b

WHERE b.bill_status = 'ACTIVE'

AND b.balance_paise > 0;


-- ================================================
-- 12. DATABASE PROTECTION TRIGGERS
-- ================================================

CREATE TRIGGER IF NOT EXISTS prevent_bill_delete

BEFORE DELETE ON bills

BEGIN

    SELECT RAISE(
        ABORT,
        'Bills cannot be permanently deleted'
    );

END;


CREATE TRIGGER IF NOT EXISTS prevent_payment_delete

BEFORE DELETE ON payments

BEGIN

    SELECT RAISE(
        ABORT,
        'Payments cannot be permanently deleted'
    );

END;


CREATE TRIGGER IF NOT EXISTS prevent_payment_update

BEFORE UPDATE ON payments

BEGIN

    SELECT RAISE(
        ABORT,
        'Payment records cannot be modified'
    );

END;


CREATE TRIGGER IF NOT EXISTS prevent_bill_number_change

BEFORE UPDATE OF bill_number ON bills

WHEN OLD.bill_number != NEW.bill_number

BEGIN

    SELECT RAISE(
        ABORT,
        'Bill number cannot be changed'
    );

END;


CREATE TRIGGER IF NOT EXISTS prevent_cancelled_bill_update

BEFORE UPDATE ON bills

WHEN OLD.bill_status = 'CANCELLED'

BEGIN

    SELECT RAISE(
        ABORT,
        'Cancelled bills cannot be modified'
    );

END;


CREATE TRIGGER IF NOT EXISTS prevent_cancelled_bill_payment

BEFORE INSERT ON payments

WHEN EXISTS (
    SELECT 1
    FROM bills
    WHERE id = NEW.bill_id
    AND bill_status = 'CANCELLED'
)

BEGIN

    SELECT RAISE(
        ABORT,
        'Payment is not allowed on a cancelled bill'
    );

END;
