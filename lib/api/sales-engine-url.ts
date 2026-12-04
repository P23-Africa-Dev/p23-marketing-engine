const DEFAULT_SALES_ENGINE_API_URL = "https://api.salesengine.thefactory23.com/api/v1";

export function resolveSalesEngineApiUrl(salesEngineUrl?: string, sharedApiUrl?: string): string {
  return salesEngineUrl?.trim().replace(/\/+$/, "") ||
    sharedApiUrl?.trim().replace(/\/+$/, "") ||
    DEFAULT_SALES_ENGINE_API_URL;
}
