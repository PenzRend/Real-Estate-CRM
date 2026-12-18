import { describe, expect, it } from "vitest";
import { idScanConfig } from "@/lib/aml/scan-config";

const ok = {
  ID_SCAN_ENABLED: "1",
  AI_VISION_BASE_URL: "https://api.mistral.ai/v1/",
  AI_VISION_API_KEY: "k",
  AI_VISION_MODEL: "mistral-small-latest",
};

describe("idScanConfig", () => {
  it("runs with its own approved, EU-hosted provider", () => {
    expect(idScanConfig(ok)).toEqual({ baseUrl: "https://api.mistral.ai/v1", apiKey: "k", model: "mistral-small-latest" });
  });

  it("is off unless switched on deliberately", () => {
    expect(idScanConfig({ ...ok, ID_SCAN_ENABLED: undefined })).toBeNull();
    expect(idScanConfig({ ...ok, ID_SCAN_ENABLED: "true" })).toBeNull();
  });

  it("never falls back to the chat AI's address or key", () => {
    const chat = { AI_BASE_URL: "https://api.mistral.ai/v1", AI_API_KEY: "k", AI_MODEL: "m" };
    expect(idScanConfig({ ...chat, ID_SCAN_ENABLED: "1" })).toBeNull();
    expect(idScanConfig({ ...ok, ...chat, AI_VISION_BASE_URL: undefined })).toBeNull();
    expect(idScanConfig({ ...ok, AI_VISION_MODEL: "" })).toBeNull();
  });

  it("refuses hosts that are not on the approved list", () => {
    expect(idScanConfig({ ...ok, AI_VISION_BASE_URL: "https://api.groq.com/openai/v1" })).toBeNull();
    expect(idScanConfig({ ...ok, AI_VISION_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai" })).toBeNull();
    expect(idScanConfig({ ...ok, AI_VISION_BASE_URL: "https://api.mistral.ai.evil.test/v1" })).toBeNull();
    expect(idScanConfig({ ...ok, AI_VISION_BASE_URL: "http://api.mistral.ai/v1" })).toBeNull();
    expect(idScanConfig({ ...ok, AI_VISION_BASE_URL: "not a url" })).toBeNull();
  });

  it("takes an explicit approved list, e.g. an Azure EU endpoint", () => {
    const azure = { ...ok, AI_VISION_BASE_URL: "https://flavio.westeurope.example.azure.com/v1", ID_SCAN_ALLOWED_HOSTS: "flavio.westeurope.example.azure.com" };
    expect(idScanConfig(azure)?.baseUrl).toBe("https://flavio.westeurope.example.azure.com/v1");
    expect(idScanConfig({ ...azure, AI_VISION_BASE_URL: "https://api.mistral.ai/v1" })).toBeNull();
  });
});
