import { buildListingDescription, buildListingTitle } from '@/lib/listings/template-builder';
import type { UnitRecord } from '@/types/inventory';

export interface PublishResult {
  mode: 'manual' | 'api';
  externalProductId?: string;
  publishedUrl?: string;
  copyTitle: string;
  copyDescription: string;
}

export interface WebsitePublisherAdapter {
  publishUnit(unit: UnitRecord): Promise<PublishResult>;
  unpublishUnit(externalProductId: string): Promise<void>;
}

/**
 * Manual publish adapter for v1 (FR-14, NFR-8).
 * Swap with ShopifyAdapter / WooCommerceAdapter once website platform is confirmed.
 */
export class ManualWebsiteAdapter implements WebsitePublisherAdapter {
  async publishUnit(unit: UnitRecord): Promise<PublishResult> {
    return {
      mode: 'manual',
      copyTitle: buildListingTitle(unit),
      copyDescription: buildListingDescription(unit),
    };
  }

  async unpublishUnit(_externalProductId: string): Promise<void> {
    // Manual mode: no remote API call
  }
}

export function getWebsiteAdapter(): WebsitePublisherAdapter {
  return new ManualWebsiteAdapter();
}
