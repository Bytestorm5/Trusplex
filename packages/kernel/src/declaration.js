/**
 * Capability declarations (spec §5, §8.3). Declarations describe what THIS
 * ACCOUNT can do, not what the vendor can do — plan tier changes limits;
 * token scope changes supported verbs. They are resolved per instance at
 * bind time, cached with a TTL, and re-resolved on credential rotation or
 * any UnsupportedError.
 */
export const declarationSupports = (declaration, feature) => declaration.supports.includes(feature);
//# sourceMappingURL=declaration.js.map