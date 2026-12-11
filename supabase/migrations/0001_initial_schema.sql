-- MacBook Intake & Inventory System - Initial Schema
-- Auth / RLS deferred to later phase; clean actor_name & unit_financials seams preserved.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
CREATE TYPE unit_status AS ENUM (
  'draft',
  'ready',
  'published',
  'reserved',
  'sold',
  'returned',
  'archived'
);

CREATE TYPE condition_grade AS ENUM (
  'mint',
  'grade_a',
  'grade_b',
  'grade_c'
);

CREATE TYPE warranty_status AS ENUM (
  'expired',
  'active',
  'applecare',
  'unknown'
);

CREATE TYPE battery_condition AS ENUM (
  'normal',
  'service_recommended'
);

CREATE TYPE keyboard_layout AS ENUM (
  'us',
  'uk',
  'other'
);

CREATE TYPE photo_kind AS ENUM (
  'product',
  'about_screen',
  'power_screen',
  'battery_public'
);

CREATE TYPE sale_channel AS ENUM (
  'website',
  'walk_in',
  'facebook'
);

CREATE TYPE return_outcome AS ENUM (
  'restock',
  'faulty'
);

CREATE TYPE audit_source AS ENUM (
  'app',
  'assistant',
  'webhook',
  'system'
);

CREATE TYPE extraction_status AS ENUM (
  'queued',
  'processing',
  'completed',
  'failed'
);

-- Suppliers
CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Intake batches per supplier delivery (FR-15)
CREATE TABLE intake_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL UNIQUE,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  unit_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_by TEXT NOT NULL DEFAULT 'dev-owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Curated Mac model catalogue (FR-6)
CREATE TABLE mac_models (
  id TEXT PRIMARY KEY,
  family TEXT NOT NULL,
  size_in NUMERIC(4,1) NOT NULL,
  release_label TEXT NOT NULL,
  release_year INTEGER NOT NULL,
  release_month INTEGER NOT NULL,
  model_identifier TEXT NOT NULL,
  chips JSONB NOT NULL DEFAULT '[]',
  cpu_core_options JSONB NOT NULL DEFAULT '[]',
  gpu_core_options JSONB NOT NULL DEFAULT '[]',
  ram_options JSONB NOT NULL DEFAULT '[]',
  storage_options JSONB NOT NULL DEFAULT '[]',
  colours JSONB NOT NULL DEFAULT '[]',
  display_in NUMERIC(4,1) NOT NULL,
  default_charger_w INTEGER NOT NULL
);

-- Website listings grouping identical configurations (Stock note)
CREATE TABLE listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  config_key TEXT NOT NULL UNIQUE,
  description TEXT,
  website_product_id TEXT,
  published_url TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Core physical unit record (qty = 1)
CREATE TABLE units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_code TEXT NOT NULL UNIQUE,
  batch_id UUID REFERENCES intake_batches(id) ON DELETE SET NULL,
  serial_number TEXT UNIQUE,
  model_id TEXT REFERENCES mac_models(id) ON DELETE SET NULL,
  model_family TEXT,
  release_label TEXT,
  chip TEXT,
  cpu_cores INTEGER,
  gpu_cores INTEGER,
  ram_gb INTEGER,
  storage_gb INTEGER,
  display_in NUMERIC(4,1),
  macos_version TEXT,
  warranty_status warranty_status DEFAULT 'unknown',
  cycle_count INTEGER,
  battery_condition battery_condition,
  max_capacity_pct INTEGER,
  charger_w INTEGER,
  colour TEXT,
  keyboard_layout keyboard_layout DEFAULT 'us',
  accessories TEXT[] NOT NULL DEFAULT '{}',
  condition_grade condition_grade,
  notes TEXT,
  selling_price BIGINT,
  discount_price BIGINT,
  status unit_status NOT NULL DEFAULT 'draft',
  pre_reserve_status unit_status,
  reserved_until TIMESTAMPTZ,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  listing_id UUID REFERENCES listings(id) ON DELETE SET NULL,
  manually_edited_fields TEXT[] NOT NULL DEFAULT '{}',
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separated cost table for clean future Owner-only RLS (NFR-4)
CREATE TABLE unit_financials (
  unit_id UUID PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  cost_price BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lock & functional checklists (FR-8, FR-9)
CREATE TABLE unit_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL UNIQUE REFERENCES units(id) ON DELETE CASCADE,
  activation_lock_off BOOLEAN NOT NULL DEFAULT false,
  mdm_free BOOLEAN NOT NULL DEFAULT false,
  firmware_password_off BOOLEAN NOT NULL DEFAULT false,
  functional_results JSONB NOT NULL DEFAULT '[]',
  checked_by TEXT NOT NULL DEFAULT 'dev-owner',
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unit photos (FR-5, FR-10, FR-12)
CREATE TABLE unit_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  original_path TEXT NOT NULL,
  display_path TEXT,
  kind photo_kind NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_cover BOOLEAN NOT NULL DEFAULT false,
  original_bytes BIGINT,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Vision AI extraction runs (FR-2, FR-3, FR-11, NFR-7)
CREATE TABLE extraction_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  model_used TEXT NOT NULL,
  status extraction_status NOT NULL DEFAULT 'queued',
  about_photo_id UUID REFERENCES unit_photos(id) ON DELETE SET NULL,
  power_photo_id UUID REFERENCES unit_photos(id) ON DELETE SET NULL,
  raw_json JSONB,
  validated_json JSONB,
  field_confidence JSONB,
  flagged_fields TEXT[] NOT NULL DEFAULT '{}',
  error_message TEXT,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- Sales (FR-18)
CREATE TABLE sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  sold_price BIGINT NOT NULL,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  channel sale_channel NOT NULL,
  payment_method TEXT NOT NULL,
  customer_name TEXT,
  customer_phone TEXT,
  sold_by TEXT NOT NULL DEFAULT 'dev-owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Returns (FR-19)
CREATE TABLE returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  sale_id UUID REFERENCES sales(id) ON DELETE SET NULL,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT NOT NULL,
  outcome return_outcome NOT NULL,
  processed_by TEXT NOT NULL DEFAULT 'dev-owner'
);

-- Price history (FR-25)
CREATE TABLE price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  old_price BIGINT,
  new_price BIGINT,
  changed_by TEXT NOT NULL DEFAULT 'dev-owner',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit log (FR-24)
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL DEFAULT 'dev-owner',
  source audit_source NOT NULL DEFAULT 'app',
  field TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  reason TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pending AI assistant actions for confirmation & undo (FR-22, FR-23)
CREATE TABLE pending_assistant_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_name TEXT NOT NULL,
  target_unit_ids UUID[] NOT NULL,
  payload JSONB NOT NULL,
  before_snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '15 minutes'),
  confirmed_at TIMESTAMPTZ,
  undone_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Performance indexes (NFR-1)
CREATE INDEX idx_units_serial ON units(serial_number);
CREATE INDEX idx_units_internal_code ON units(internal_code);
CREATE INDEX idx_units_status ON units(status);
CREATE INDEX idx_units_chip ON units(chip);
CREATE INDEX idx_units_listing ON units(listing_id);
CREATE INDEX idx_units_received_at ON units(received_at);
CREATE INDEX idx_audit_log_unit_at ON audit_log(unit_id, at DESC);
CREATE INDEX idx_extraction_runs_unit ON extraction_runs(unit_id, created_at DESC);
