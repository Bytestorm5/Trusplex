/**
 * The connector registry. Connectors and in-house services register through
 * the same door and are indistinguishable afterwards (spec §3) — the
 * dashboard cannot tell whether `dns` resolves to Cloudflare or
 * `domain_search` resolves to our own checker (spec §12).
 */

import {
  type Capability,
  type Connector,
  type ConnectorId,
  ValidationError,
  asCapability,
} from "@trusplex/kernel";

const PORTABILITY = new Set(["standard", "common", "proprietary"]);

/** Structural manifest validation (spec §10, manifest validation row). */
export function validateManifest(connector: Connector): void {
  const { manifest } = connector;
  if (connector.id !== manifest.id) {
    throw new ValidationError(
      `Connector id ${connector.id} does not match manifest id ${manifest.id}`,
    );
  }
  for (const capability of manifest.capabilities) {
    asCapability(capability); // throws unless lowercase snake_case
  }
  for (const [capability, extensions] of Object.entries(manifest.extensions)) {
    if (!manifest.capabilities.includes(capability as Capability)) {
      throw new ValidationError(
        `Manifest ${manifest.id} declares extensions for unimplemented capability ${capability}`,
      );
    }
    for (const extension of extensions) {
      if (!extension.key.startsWith(`ext.`)) {
        throw new ValidationError(
          `Extension key must be namespaced ext.<connector>.*: ${extension.key}`,
        );
      }
      if (!extension.schema || Object.keys(extension.schema).length === 0) {
        throw new ValidationError(
          `Extension ${extension.key} is missing its JSON Schema (spec §10)`,
        );
      }
      if (!PORTABILITY.has(extension.portability)) {
        throw new ValidationError(
          `Extension ${extension.key} is missing a portability annotation`,
        );
      }
    }
  }
  for (const linked of manifest.linkedWrites) {
    if (!manifest.capabilities.includes(linked.from) || !manifest.capabilities.includes(linked.to)) {
      throw new ValidationError(
        `Linked write ${linked.from}→${linked.to} names a capability ${manifest.id} does not implement`,
      );
    }
  }
}

export class ConnectorRegistry {
  private readonly connectors = new Map<ConnectorId, Connector>();

  register(connector: Connector): void {
    validateManifest(connector);
    if (this.connectors.has(connector.id)) {
      throw new ValidationError(`Connector ${connector.id} already registered`);
    }
    this.connectors.set(connector.id, connector);
  }

  get(id: ConnectorId): Connector {
    const connector = this.connectors.get(id);
    if (!connector) {
      throw new ValidationError(`No connector registered with id ${id}`);
    }
    return connector;
  }

  has(id: ConnectorId): boolean {
    return this.connectors.has(id);
  }

  all(): Connector[] {
    return [...this.connectors.values()];
  }

  /** Every registered connector implementing a capability — vendor or in-house. */
  implementing(capability: Capability): Connector[] {
    return this.all().filter((connector) =>
      connector.manifest.capabilities.includes(capability),
    );
  }
}
