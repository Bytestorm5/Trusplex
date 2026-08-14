/**
 * Resource addressing (spec §7.3). Resource identifiers are unique within a
 * Provider Account only, so every resource is addressed by URN:
 *
 *   trusplex:{accountId}:{capability}:{resourceType}:{providerResourceId}
 *
 * `accountId` is our opaque ULID, never the vendor's identifier. A bare
 * provider resource ID must never cross a package boundary above the
 * connector layer.
 */
import { asCapability } from "./ids.js";
import { ValidationError } from "./errors.js";
const PREFIX = "trusplex";
const SEGMENT = /^[A-Za-z0-9_-]+$/;
/**
 * Provider resource ids may contain arbitrary characters (some vendors use
 * `/` or `:`); the final URN segment is therefore percent-encoded.
 */
export function makeUrn(parts) {
    const { accountId, capability, resourceType, providerResourceId } = parts;
    if (!SEGMENT.test(accountId)) {
        throw new ValidationError(`Invalid accountId in URN: ${accountId}`);
    }
    if (!SEGMENT.test(resourceType)) {
        throw new ValidationError(`Invalid resourceType in URN: ${resourceType}`);
    }
    if (providerResourceId.length === 0) {
        throw new ValidationError("providerResourceId must be non-empty");
    }
    const encoded = encodeURIComponent(providerResourceId);
    return `${PREFIX}:${accountId}:${capability}:${resourceType}:${encoded}`;
}
export function parseUrn(value) {
    const segments = value.split(":");
    if (segments.length !== 5 || segments[0] !== PREFIX) {
        throw new ValidationError(`Not a Trusplex resource URN: ${value}`);
    }
    const [, accountId, capability, resourceType, encodedId] = segments;
    if (!SEGMENT.test(accountId) || !SEGMENT.test(resourceType) || encodedId.length === 0) {
        throw new ValidationError(`Malformed resource URN: ${value}`);
    }
    return {
        accountId: accountId,
        capability: asCapability(capability),
        resourceType,
        providerResourceId: decodeURIComponent(encodedId),
    };
}
export const isUrn = (value) => {
    try {
        parseUrn(value);
        return true;
    }
    catch {
        return false;
    }
};
//# sourceMappingURL=urn.js.map