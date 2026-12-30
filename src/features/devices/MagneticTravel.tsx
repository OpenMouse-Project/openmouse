import { useCallback } from "react";
import type { MagneticButtonsStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { InterfaceLocale } from "../settings/interface-preferences";
import { subscribeButtonDepth } from "../../device/controller";
import { TravelGraph } from "./TravelGraph";

const LEVEL_TICKS = [0, 2, 4, 6, 8, 10, 12];
const PERCENT_TICKS = [0, 50, 100];

export function MagneticTravel({ magnetic, locale, brand }: {
  magnetic: MagneticButtonsStatus; locale: InterfaceLocale; brand: string;
}) {
  const levelScale = brand === "Keychron";
  const subscribe = useCallback((listener: (left: number | null, right: number | null) => void) => {
    const depth = (value: number) => {
      const percent = Math.max(0, Math.min(100, value));
      return levelScale ? Math.max(0, Math.min(12, (Math.round(percent * .65) - 5) / 5)) : percent;
    };
    return subscribeButtonDepth((left, right) => Number.isFinite(left) && Number.isFinite(right)
      ? listener(depth(left), depth(right)) : listener(null, null));
  }, [levelScale]);
  const threshold = (side: 0 | 1) => {
    const button = magnetic.buttons[side]!;
    if (button.triggerPoint == null || button.switchType === "optical") return null;
    return levelScale ? button.triggerPoint : button.triggerPoint / magnetic.triggerPointRange.max * 100;
  };
  return <TravelGraph
    locale={locale}
    subscribe={subscribe}
    maximum={levelScale ? 12 : 100}
    ticks={levelScale ? LEVEL_TICKS : PERCENT_TICKS}
    format={(value) => levelScale ? value < .5 ? "-" : `${Math.round(value)}` : `${Math.round(value)}%`}
    thresholds={[threshold(0), threshold(1)]}
  />;
}
