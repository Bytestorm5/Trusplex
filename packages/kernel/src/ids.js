/**
 * Branded identifier types (spec §2). These are compile-time brands over
 * strings — the kernel assigns no ids; the engine does. The brand exists so
 * that a vendor's account identifier can never be passed where our opaque
 * AccountId is expected: almost every multi-account bug reduces to code that
 * conflated a Connector with a Provider Account.
 */
export const asAccountId = (value) => value;
export const asConnectorId = (value) => value;
export const asProjectId = (value) => value;
const CAPABILITY_PATTERN = /^[a-z][a-z0-9_]*$/;
/** Capabilities are lowercase snake_case by decree; this throws on drift. */
export const asCapability = (value) => {
    if (!CAPABILITY_PATTERN.test(value)) {
        throw new Error(`Capability ids are lowercase snake_case (got ${JSON.stringify(value)})`);
    }
    return value;
};
//# sourceMappingURL=ids.js.map