import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { SupportedClient } from "./device-clients.ts";

/**
 * Preview stand-in for the ROG Harpe Ace Mini remap page. Everything answers
 * from memory so the ASUS card stays interactive: no mouse is read and nothing
 * is written to a device.
 */

/** In-memory stand-in so the ASUS remap card stays interactive in previews. */
export function asusButtonPreviewClient(initial: MouseStatus): SupportedClient {
  const status = structuredClone(initial);
  const client = {
    device: {} as HIDDevice,
    pollIntervalMs: 0,
    open: async () => undefined,
    close: async () => undefined,
    readStatus: async () => structuredClone(status),
    setButtonBinding: async (_button: string, action: unknown) => action,
    resetButtonBindings: async () => undefined,
  };
  return client as unknown as SupportedClient;
}
