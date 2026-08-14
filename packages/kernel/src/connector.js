/**
 * The connector factory contract (spec §8.1). A connector's default export
 * is a PURE FACTORY, called once per Provider Account per process;
 * everything mutable lives on the returned instance. Module-level state,
 * `process.env`, and singleton exports are forbidden and lint-enforced.
 *
 * In-house services (`packages/services/*`) implement this same contract —
 * the registry cannot tell the difference, and that indistinguishability is
 * the load-bearing architectural claim (spec §3, §12).
 */
export {};
//# sourceMappingURL=connector.js.map