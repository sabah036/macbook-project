import { generateObject } from 'ai';
import { z } from 'zod';
import { getVisionModelCandidates } from '@/lib/ai/provider';
import {
  validateExtractedSpecs,
  type ValidatedSpecsResult,
} from '@/lib/validation/spec-validator';
import type { ExtractedRawSpecs } from '@/types/inventory';

export const ExtractedSpecsSchema = z.object({
  model_family: z
    .enum(['MacBook Air', 'MacBook Pro'])
    .nullable()
    .describe('Model family from the About heading, e.g. MacBook Pro or MacBook Air'),
  display_in: z
    .number()
    .nullable()
    .describe('Display size in inches from the heading or Displays row, e.g. 13.3, 13.6, 14.2, 15.3, 16.2'),
  release_label: z
    .string()
    .nullable()
    .describe('Release subheading e.g. "Nov 2024", "2023", "M1, 2020"'),
  chip: z
    .string()
    .nullable()
    .describe('Chip or Processor row e.g. "M1", "M2 Pro", "M4", "Intel i7"'),
  ram_gb: z
    .number()
    .nullable()
    .describe('Memory in GB as integer, e.g. 8, 16, 24, 32, 36, 48, 64'),
  storage_raw_text: z
    .string()
    .nullable()
    .describe('Exact storage capacity text shown on screen, e.g. "494.38 GB" or "1 TB"'),
  serial_number: z
    .string()
    .nullable()
    .describe('Mac Serial Number from the About screen ONLY. Never read battery serial from Power report.'),
  battery_serial_number: z
    .string()
    .nullable()
    .describe('Battery serial from Power report if visible, used only to prevent confusion with Mac serial.'),
  device_name: z
    .string()
    .nullable()
    .describe('Previous owner Name row if visible (will be discarded).'),
  macos_version: z
    .string()
    .nullable()
    .describe('macOS version e.g. "macOS Sequoia 15" or "macOS Sonoma 14"'),
  warranty_status: z
    .enum(['expired', 'active', 'applecare', 'unknown'])
    .nullable()
    .describe('Coverage row status'),
  cycle_count: z
    .number()
    .nullable()
    .describe('Battery Cycle Count from Power report Health Information'),
  battery_condition: z
    .enum(['normal', 'service_recommended'])
    .nullable()
    .describe('Battery Condition from Power report'),
  max_capacity_pct: z
    .number()
    .nullable()
    .describe('Maximum Capacity percentage integer from Power report, e.g. 94'),
  charger_w: z
    .number()
    .nullable()
    .describe('AC Charger Wattage in watts from Power report, e.g. 67, 70, 140; null if not connected'),
  confidence: z
    .record(z.string(), z.number().min(0).max(1))
    .describe('Confidence score 0..1 for each extracted field key'),
});

const EXTRACTION_SYSTEM_PROMPT = `You are a precision spec extractor for used Apple MacBooks.
You receive two phone photos:
1) macOS "About This Mac" (either modern System Settings -> General -> About, OR older/Intel macOS About window with Processor and Graphics rows).
2) macOS "System Report -> Power" (Health Information + AC Charger Information).

CRITICAL RULES:
- Read the Mac's Serial Number ONLY from Photo 1 (About). NEVER copy the battery's serial number from Photo 2 into serial_number.
- Ignore the previous owner's Name row and Startup Disk name; do NOT use the Name row to infer the chip or model.
- Extract storage_raw_text exactly as displayed (e.g. "494.38 GB", "994.66 GB").
- If a field is unreadable, glare-obscured, or missing from the photos, return null and set its confidence below 0.5.`;

export interface ExtractionPipelineResult {
  modelUsed: string;
  raw: ExtractedRawSpecs;
  validated: ValidatedSpecsResult;
  estimatedCostUsd: number;
}

export async function extractSpecsFromPhotos(
  aboutImage: Buffer,
  aboutMimeType: string,
  powerImage: Buffer,
  powerMimeType: string,
): Promise<ExtractionPipelineResult> {
  // Try each model in turn so one overloaded/retired model doesn't fail the whole run
  const candidates = getVisionModelCandidates();
  const errors: string[] = [];
  let object: z.infer<typeof ExtractedSpecsSchema> | null = null;
  let usage: { inputTokens?: number; outputTokens?: number } | undefined;
  let modelName = candidates[0].modelName;

  for (const candidate of candidates) {
    try {
      const res = await generateObject({
        model: candidate.model,
        schema: ExtractedSpecsSchema,
        system: EXTRACTION_SYSTEM_PROMPT,
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(90_000),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Photo 1 (About This Mac) and Photo 2 (System Report -> Power):' },
              { type: 'image', image: aboutImage, mediaType: aboutMimeType },
              { type: 'image', image: powerImage, mediaType: powerMimeType },
            ],
          },
        ],
      });
      object = res.object;
      usage = res.usage;
      modelName = candidate.modelName;
      break;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${candidate.modelName}: ${message}`);
    }
  }

  if (!object) {
    throw new Error(`All AI models failed. ${errors.join(' | ')}`);
  }

  const raw: ExtractedRawSpecs = {
    model_family: object.model_family,
    display_in: object.display_in,
    release_label: object.release_label,
    chip: object.chip,
    ram_gb: object.ram_gb,
    storage_raw_text: object.storage_raw_text,
    serial_number: object.serial_number,
    battery_serial_number: object.battery_serial_number,
    device_name: object.device_name,
    macos_version: object.macos_version,
    warranty_status: object.warranty_status ?? 'unknown',
    cycle_count: object.cycle_count,
    battery_condition: object.battery_condition,
    max_capacity_pct: object.max_capacity_pct,
    charger_w: object.charger_w,
    confidence: object.confidence,
  };

  const validated = validateExtractedSpecs(raw);
  const totalTokens = (usage?.inputTokens ?? 1500) + (usage?.outputTokens ?? 400);
  const estimatedCostUsd = Number(((totalTokens / 1_000_000) * 0.25).toFixed(6));

  return {
    modelUsed: modelName,
    raw,
    validated,
    estimatedCostUsd,
  };
}
