import { describe, expect, it } from "vitest";
import { resolveSalesEngineApiUrl } from "./sales-engine-url";

describe("Sales Engine API URL", () => {
  it("uses the real Sales Engine API when no environment file is present", () => {
    expect(resolveSalesEngineApiUrl()).toBe("https://api.salesengine.thefactory23.com/api/v1");
  });

  it("prefers the dedicated Sales Engine URL over the shared backend", () => {
    expect(resolveSalesEngineApiUrl("http://localhost:8001/api/v1", "http://localhost:8080/api/v1"))
      .toBe("http://localhost:8001/api/v1");
  });

  it("supports the shared API configuration when no dedicated URL is supplied", () => {
    expect(resolveSalesEngineApiUrl(undefined, "https://example.com/api/v1"))
      .toBe("https://example.com/api/v1");
  });

  it("treats empty environment values as unset", () => {
    expect(resolveSalesEngineApiUrl("  ", "")).toBe("https://api.salesengine.thefactory23.com/api/v1");
  });

  it("removes whitespace and trailing slashes before appending auth paths", () => {
    expect(`${resolveSalesEngineApiUrl(" https://example.com/api/v1/// ")}/auth/login`)
      .toBe("https://example.com/api/v1/auth/login");
  });
});
