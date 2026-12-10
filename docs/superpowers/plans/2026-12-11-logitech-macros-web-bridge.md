# Logitech macros on the website and in Bridge

Port of Desktop's Logitech macros (onyxhq-dev/Desktop feat/logitech-macros) to
the website (openmouse) and Bridge (OpenMouse-Bridge, GPUI 1.0). Protocol work
is done: onyxhq-dev/mouse-protocol feat/logitech-divert a7fc19d.

## Contract between the website and Bridge

A macro body, the same four types as Desktop:

```json
{ "mode": "once" | "hold" | "toggle" | "sequence",
  "steps":   [{ "usage": 4, "down": true, "delay": 20 }],
  "hold":    [],
  "release": [] }
```

`usage` is a HID keyboard usage (0xE0-0xE7 for Ctrl/Shift/Alt/Win), `delay` the
wait in ms before the step, as in Desktop.

- A profile snapshot's `hostButtons[bit]` may be `{ "macro": body }` besides the
  existing `{ key, modifiers }` and `{ consumer }`.
- Bridge's default profile snapshot may hold `triggerMacros`: `{ "104": body }`,
  keyed by the F13-F24 usage a stored "once" macro on the mouse presses. Bridge
  watches those keys while it runs, swallows them and plays the body (Toggle on
  onboard mice).

## Website (openmouse)

1. Pin `@openmouse/protocol` to the fork commit.
2. `describeAssignment`: a macro link is `00 <sector> 00 00`.
3. Macro library in localStorage, editor that records presses and releases with
   their timing, and the four types.
4. Button map: a Commands / Macros switch in the command column. Macros lists
   the library with Use, Edit, Delete and New macro.
   - Stored profile: No repeat, Repeat while holding and Sequence are staged
     like any other button change and written as an onboard macro. Toggle
     needs Bridge: it takes a free F13-F24 key, stages a stored macro that
     presses it and saves `triggerMacros` in Bridge's default profile.
   - Host mode (game profile or the Host page with Bridge): `hostButtons[bit] =
     { macro }`.
5. Strings in English and every locale.

## Bridge

1. `hostButtons` macros parse into an action that a macro player runs: once,
   hold, toggle, sequence, the same timing rules as Desktop's player.
2. Ctrl/Shift/Alt/Win as single keys on Windows, Linux and macOS.
3. Trigger keys: Windows low-level keyboard hook, macOS event tap, Linux grab of
   the Logitech mouse's keyboard events with a uinput pass-through, as in
   Desktop. Only while the default profile has `triggerMacros`.

## Not in this pass

MX-style mice (0x1B04 diversion) through Bridge; the website offers host
buttons only on mice with a button map, and Bridge's helper only reads the side
buttons of a mouse on Host.
