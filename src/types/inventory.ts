export type UnitStatus =
  | 'draft'
  | 'ready'
  | 'published'
  | 'reserved'
  | 'sold'
  | 'returned'
  | 'archived';

export type ConditionGrade = 'sealed' | 'mint' | 'grade_a' | 'grade_b' | 'grade_c';
export type WarrantyStatus = 'expired' | 'active' | 'applecare' | 'unknown';
export type BatteryCondition = 'normal' | 'service_recommended';
export type KeyboardLayout = 'us' | 'uk' | 'other';
export type PhotoKind = 'product' | 'about_screen' | 'power_screen' | 'battery_public';
export type SaleChannel = 'website' | 'walk_in' | 'facebook';
export type ReturnOutcome = 'restock' | 'faulty';
export type AuditSource = 'app' | 'assistant' | 'webhook' | 'system';
export type ExtractionStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface FunctionalCheckResult {
  item: string;
  label: string;
  status: 'pass' | 'fail';
  note?: string;
}

export interface UnitChecks {
  id?: string;
  unit_id: string;
  activation_lock_off: boolean;
  mdm_free: boolean;
  firmware_password_off: boolean;
  functional_results: FunctionalCheckResult[];
  checked_by?: string;
  checked_at?: string;
}

export interface UnitPhoto {
  id: string;
  unit_id: string;
  original_path: string;
  display_path: string | null;
  kind: PhotoKind;
  sort_order: number;
  is_cover: boolean;
  original_bytes: number | null;
  taken_at: string;
}

export interface UnitRecord {
  id: string;
  internal_code: string;
  batch_id: string | null;
  serial_number: string | null;
  model_id: string | null;
  model_family: string | null;
  release_label: string | null;
  chip: string | null;
  cpu_cores: number | null;
  gpu_cores: number | null;
  ram_gb: number | null;
  storage_gb: number | null;
  display_in: number | null;
  macos_version: string | null;
  warranty_status: WarrantyStatus;
  cycle_count: number | null;
  battery_condition: BatteryCondition | null;
  max_capacity_pct: number | null;
  charger_w: number | null;
  colour: string | null;
  keyboard_layout: KeyboardLayout;
  accessories: string[];
  condition_grade: ConditionGrade | null;
  notes: string | null;
  selling_price: number | null;
  discount_price: number | null;
  market_price: number | null;
  cost_price?: number | null;
  status: UnitStatus;
  pre_reserve_status: UnitStatus | null;
  reserved_until: string | null;
  supplier_id: string | null;
  listing_id: string | null;
  manually_edited_fields: string[];
  received_at: string;
  created_at: string;
  updated_at: string;
  unit_checks?: UnitChecks | null;
  unit_photos?: UnitPhoto[];
  supplier?: { id: string; name: string } | null;
}

export interface ExtractionRun {
  id: string;
  unit_id: string;
  model_used: string;
  status: ExtractionStatus;
  raw_json: Record<string, unknown> | null;
  validated_json: Record<string, unknown> | null;
  field_confidence: Record<string, number> | null;
  flagged_fields: string[];
  about_photo_id?: string | null;
  power_photo_id?: string | null;
  error_message: string | null;
  estimated_cost_usd: number;
  created_at: string;
  completed_at: string | null;
}

export interface ExtractedRawSpecs {
  model_family?: string | null;
  display_in?: number | null;
  release_label?: string | null;
  chip?: string | null;
  ram_gb?: number | null;
  storage_raw_text?: string | null;
  storage_gb?: number | null;
  serial_number?: string | null;
  battery_serial_number?: string | null;
  device_name?: string | null;
  startup_disk_name?: string | null;
  macos_version?: string | null;
  warranty_status?: WarrantyStatus | null;
  cycle_count?: number | null;
  battery_condition?: BatteryCondition | null;
  max_capacity_pct?: number | null;
  charger_w?: number | null;
  confidence?: Record<string, number>;
}
