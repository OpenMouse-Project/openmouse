import { useEffect, useState } from "react";
import { isBridgeHidActive, subscribeBridgeHidActive } from "./bridge-hid";

export function useBridgeActive(): boolean {
  const [active, setActive] = useState(isBridgeHidActive());
  useEffect(() => subscribeBridgeHidActive(setActive), []);
  return active;
}
