/**
 * The three-layer object envelope (spec §5): Core, Extensions, Raw.
 *
 * `raw` being always present is not a convenience — it is the specific
 * architectural answer to the lowest-common-denominator failure that killed
 * libcloud and jclouds. It is never optional, never stripped in production,
 * never omitted "to save space."
 */
export {};
//# sourceMappingURL=envelope.js.map