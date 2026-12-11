import { ApiError } from "./ApiError.js";

export function normalizeURL(input) {
    if (typeof input !== "string" || !input.trim()) {
        throw new ApiError(400, "URL is required");
    }

    const value = input.trim();
    const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(value);
    const candidate = hasScheme ? value : `https://${value}`;

    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        throw new ApiError(400, "Invalid URL");
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new ApiError(400, "Only http and https URLs are allowed");
    }

    return parsed.href;
}
