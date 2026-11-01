#!/usr/bin/env python3

import datetime
from collections import defaultdict

brand = "Pioneer"
controller_id = "DDJ-GRV6"
model = f"{brand}-{controller_id}"
prefix = "PioneerDDJGRV6"


def getIndent(level):
    return " " * (4 * level)


class XmlConfig:
    """
    Simplify printing of the repeatitive control/output blocks
    """

    def __init__(self):
        self.kv = {}
        self.out_sections = defaultdict(list)

    def dump(self, indentLevel, block, entries):
        result = []
        result.append(getIndent(indentLevel + 1) + f"<{block}>")
        ident = getIndent(indentLevel + 2)

        for key in entries:
            val = self.kv.get(key)
            result.append(f"{ident}<{key}>{val}</{key}>")
        result.append(getIndent(indentLevel + 1) + f"</{block}>")
        return result

    def print(self, indentLevel, block, entries):
        s = self.dump(indentLevel, block, entries)
        self.out_sections[block].append("\n".join(s))

    def comment(self, indentLevel, block, text):
        self.out_sections[block].append(getIndent(indentLevel) + text)

    def print_section(self, indentLevel, name):
        print(getIndent(indentLevel) + f"<{name}s>")
        print("\n".join(self.out_sections.get(name)))
        print(getIndent(indentLevel) + f"</{name}s>")

    # def close_block(self, indentLevel):
    # return getIndent(indentLevel)+f'</{self.block}s>'


def hexfmt(val):
    return f"0x{val:02X}"


def gen_description(hwid, feature, deck_num, modus):
    return f"{hwid} {feature} - Deck {deck_num} - {modus}"


def section_header():
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    print(f'''\
<?xml version="1.0" encoding="utf-8"?>
<MixxxMIDIPreset schemaVersion="1" mixxxVersion="2.5">
    <info>
        <name>{brand} {controller_id}</name>
        <author>Jörg Beyer</author>
        <description>Midi Mapping for the {brand} {controller_id}, {now}</description>
        <forums>TBD</forums>
    </info>
    <controller id="{controller_id}">
        <scriptfiles>
            <file filename="midi-components-0.0.js"/>
            <file filename="common-controller-scripts.js"/>
            <file functionprefix="{prefix}" filename="{model}-scripts.js"/>
        </scriptfiles>
''')


def section_footer():
    print("""\
    </controller>
</MixxxMIDIPreset>
""")


def section_browsing(xc, num_decks):
    il = 2  # indent level
    xc.comment(il, "control", "<!--")
    xc.comment(il, "control", "**")
    xc.comment(
        il, "control", "** Browsing functionality: top middle section with the jogwhhel"
    )
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "-->")

    entries = ["description", "group", "key", "status", "midino", "options"]

    xc.kv["description"] = "B1 BROWSE - rotate - Scroll tracklist/tree view"
    xc.kv["group"] = "[Library]"
    xc.kv["key"] = "MoveVertical"
    xc.kv["status"] = "0xB6"
    xc.kv["midino"] = "0x40"
    xc.kv["key"] = "MoveVertical"
    xc.kv["options"] = "<SelectKnob/>"
    xc.print(il, "control", entries)

    xc.kv["description"] = (
        "B1 BROWSE - press - Move cursor between track list and tree view"
    )
    xc.kv["key"] = "MoveFocusForward"
    xc.kv["status"] = "0x96"
    xc.kv["midino"] = "0x41"
    xc.kv["options"] = "<Normal/>"
    xc.print(il, "control", entries)

    xc.kv["description"] = (
        "B1 BROWSE +SHIFT - press - Move cursor between track list and tree view"
    )
    xc.kv["key"] = "MoveFocusBackward"
    xc.kv["midino"] = "0x42"
    xc.print(il, "control", entries)

    xc.kv["status"] = "0x96"
    xc.kv["midino"] = "0x46"
    xc.kv["key"] = "LoadSelectedTrack"
    xc.kv["options"] = "<Normal/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("B6", "LOAD", i + 1, "normal")
        xc.kv["midino"] = hexfmt(int("0x46", 16) + i)
        xc.print(il, "control", entries)

    xc.comment(il, "control", "<!-- not mapped: tilt in all 4 directions. B2-B5 -->")


def section_deck(xc, num_decks):
    il = 2  # indent level
    xc.comment(il, "control", "<!--")
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "** the decks")
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "-->")

    entries = ["description", "group", "key", "status", "midino", "options"]

    # shift pressed
    xc.kv["key"] = f"{prefix}.shiftPressed"
    xc.kv["midino"] = "0x3F"
    xc.kv["options"] = "<Script-Binding/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D3", "SHIFT", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    # Play/Pause (0x0B) and Shift+Play (0x47) — both handled by PlayButton Component.
    # Hardware sends 0x0B normally, 0x47 when SHIFT is held. PlayButton checks the
    # deck's shift state and uses reverseroll when shifted, play when unshifted.
    xc.kv["key"] = f"{prefix}.playButtonInput"
    xc.kv["options"] = "<Script-Binding/>"
    for midino, label in [("0x0B", "Play/Pause"), ("0x47", "shift Play/Pause")]:
        xc.kv["midino"] = midino
        for i in range(num_decks):
            xc.kv["group"] = f"[Channel{i + 1}]"
            xc.kv["description"] = gen_description("D1", label, i + 1, "normal")
            xc.kv["status"] = hexfmt(int("0x90", 16) + i)
            xc.print(il, "control", entries)

    # CUE (0x0C) and Shift+CUE (0x48) — both handled by CueButton Component.
    # Hardware sends 0x0C normally, 0x48 when SHIFT is held.
    xc.kv["key"] = f"{prefix}.cueButtonInput"
    xc.kv["options"] = "<Script-Binding/>"
    for midino, label in [("0x0C", "set/call cue"), ("0x48", "shift+cue start_play")]:
        xc.kv["midino"] = midino
        for i in range(num_decks):
            xc.kv["group"] = f"[Channel{i + 1}]"
            xc.kv["description"] = gen_description("D2", label, i + 1, "normal")
            xc.kv["status"] = hexfmt(int("0x90", 16) + i)
            xc.print(il, "control", entries)

    # turn the jog
    xc.comment(il, "control", "<!-- jog dial start -->")
    # All three wheel midinos route to the same Component inputWheel handler.
    xc.kv["key"] = f"{prefix}.jogWheelInput"
    xc.kv["options"] = "<Script-Binding/>"
    for midino, label in [("0x22", "Vinyl mode ON scratch"), ("0x21", "pitch bend"), ("0x23", "Vinyl mode OFF pitch bend")]:
        xc.kv["midino"] = midino
        for i in range(num_decks):
            xc.kv["group"] = f"[Channel{i + 1}]"
            xc.kv["description"] = gen_description("D4", "Jog Platter " + label, i + 1, "normal")
            xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
            xc.print(il, "control", entries)

    # Shift+jog search stays as a raw function (different midino, different behavior)
    xc.kv["key"] = f"{prefix}.jogSearch"
    xc.kv["midino"] = "0x29"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D4", "Jog Platter", i + 1, "search")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    # Both touch midinos route to the same Component inputTouch handler.
    xc.kv["key"] = f"{prefix}.jogTouchInput"
    for midino, label in [("0x36", "touch low speed"), ("0x67", "touch high speed")]:
        xc.kv["midino"] = midino
        for i in range(num_decks):
            xc.kv["group"] = f"[Channel{i + 1}]"
            xc.kv["description"] = gen_description("D4", "Jog Platter " + label, i + 1, "normal")
            xc.kv["status"] = hexfmt(int("0x90", 16) + i)
            xc.print(il, "control", entries)

    xc.comment(il, "control", "<!-- jog dial end -->")

    xc.comment(il, "control", "<!-- tempo slider start -->")
    xc.kv["key"] = f"{prefix}.tempoSliderMSB"
    xc.kv["midino"] = "0x00"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D18", "Tempo Slider", i + 1, "fade MSB")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)
    xc.kv["key"] = f"{prefix}.tempoSliderLSB"
    xc.kv["midino"] = "0x20"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D18", "Tempo Slider", i + 1, "fade LSB")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)
    xc.comment(il, "control", "<!-- tempo slider end -->")

    # Mixxx control keys — must use Normal, not Script-Binding
    xc.kv["options"] = "<Normal/>"
    xc.kv["midino"] = "0x10"
    xc.kv["key"] = "loop_in"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "LOOP IN/4 BEAT", i + 1, "press, set loop in"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["midino"] = "0x11"
    xc.kv["key"] = "loop_out"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "LOOP IN/4 BEAT", i + 1, "press, set loop out"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["midino"] = "0x4D"
    xc.kv["key"] = "reloop_toggle"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "RELOOP/EXIT", i + 1, "loop off, loop on"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["midino"] = "0x50"
    xc.kv["key"] = "reloop_andstop"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "RELOOP/EXIT + shift", i + 1, "reloop and  stop"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    # JS functions — back to Script-Binding
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["midino"] = "0x4C"
    xc.kv["key"] = f"{prefix}.toggleLoopAdjustIn"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "shift LOOP in", i + 1, "adjust loop in"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["midino"] = "0x77"  # confirmed from hardware (was 0x4E)
    xc.kv["key"] = f"{prefix}.toggleLoopAdjustOut"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description(
            "D7", "shift LOOP out", i + 1, "adjust loop out"
        )
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)

    # beat sync — both 0x58 (normal) and 0x5C (shift state LED alias)
    # handled by SyncButton Component; LED output managed internally via sendShifted
    xc.kv["key"] = f"{prefix}.syncButtonInput"
    xc.kv["options"] = "<Script-Binding/>"
    for midino, label in [("0x58", "beat sync"), ("0x5C", "beat sync (shift LED)")]:
        xc.kv["midino"] = midino
        for i in range(num_decks):
            xc.kv["group"] = f"[Channel{i + 1}]"
            xc.kv["description"] = gen_description("D19", "Deck", i + 1, label)
            xc.kv["status"] = hexfmt(int("0x90", 16) + i)
            xc.print(il, "control", entries)

    # MASTER TEMPO (Key Lock) — 0x1A; TEMPO RANGE (shift) — 0x60
    xc.kv["key"] = "keylock"
    xc.kv["midino"] = "0x1A"
    xc.kv["options"] = "<Normal/>"
    xc.kv["on"] = "0x7F"
    xc.kv["minimum"] = "0.5"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-TEMPO", "MASTER TEMPO key lock", i + 1, "normal")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)
        xc.print(il, "output", entries + ["on", "minimum"])

    xc.kv["key"] = f"{prefix}.tempoRangeButton"
    xc.kv["midino"] = "0x60"
    xc.kv["options"] = "<Script-Binding/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-TEMPO", "TEMPO RANGE cycle", i + 1, "shift")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)

    # QUANTIZE — 0x35
    xc.kv["key"] = "quantize"
    xc.kv["midino"] = "0x35"
    xc.kv["options"] = "<Normal/>"
    xc.kv["on"] = "0x7F"
    xc.kv["minimum"] = "0.5"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-QUANTIZE", "QUANTIZE", i + 1, "toggle")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)
        xc.print(il, "output", entries + ["on", "minimum"])

    # SLIP — 0x40; VINYL (shift 0x17) not mapped — hardware switches jog MIDI note natively
    xc.kv["key"] = "slip_enabled"
    xc.kv["midino"] = "0x40"
    xc.kv["options"] = "<Normal/>"
    xc.kv["on"] = "0x7F"
    xc.kv["minimum"] = "0.5"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-SLIP", "SLIP", i + 1, "toggle")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)
        xc.print(il, "output", entries + ["on", "minimum"])

    # CALL ◄ loop ÷2 (0x51) / CALL ► loop ×2 (0x53)
    xc.kv["key"] = "loop_halve"
    xc.kv["midino"] = "0x51"
    xc.kv["options"] = "<Normal/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-CALL", "CALL left loop /2", i + 1, "normal")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "loop_double"
    xc.kv["midino"] = "0x53"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-CALL", "CALL right loop x2", i + 1, "normal")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)

    # KEY SYNC (0x65) / KEY RESET — shift+KEY SYNC (0x64)
    xc.kv["key"] = "sync_key"
    xc.kv["midino"] = "0x65"
    xc.kv["options"] = "<Normal/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-KEY", "KEY SYNC", i + 1, "normal")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "reset_key"
    xc.kv["midino"] = "0x64"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("D-KEY", "KEY RESET", i + 1, "shift")
        xc.kv["status"] = hexfmt(0x90 + i)
        xc.print(il, "control", entries)


def section_mixer(xc, num_decks):
    il = 2  # indent level
    xc.comment(il, "control", "<!--")
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "** the Mixxer")
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "-->")

    entries = ["description", "group", "key", "status", "midino", "options"]

    xc.kv["description"] = "Crossfader - slider M1"
    xc.kv["group"] = "[Master]"
    xc.kv["key"] = "crossfader"
    xc.kv["status"] = "0xB6"
    xc.kv["group"] = "[Master]"

    xc.kv["midino"] = "0x1F"
    xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
    xc.print(il, "control", entries)

    # shift pressed
    xc.kv["key"] = "volume"
    xc.kv["midino"] = "0x13"
    xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("M2", "CH Fader", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "pfl"
    xc.kv["midino"] = "0x54"
    xc.kv["options"] = "<toggle/>"
    xc.kv["on"] = "0x7F"
    xc.kv["minimum"] = "0.5"
    for i in range(num_decks):
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("M7", "CH CUE", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0x90", 16) + i)
        xc.print(il, "control", entries)
        xc.print(il, "output", entries + ["on", "minimum"])

    xc.kv["key"] = f"{prefix}.masterCue"
    xc.kv["group"] = "[Master]"
    xc.kv["description"] = "M9 MASTER CUE - toggle master output in headphones"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["status"] = "0x96"
    xc.kv["midino"] = "0x63"
    xc.print(il, "control", entries)

    xc.kv["key"] = "pregain"
    for i in range(num_decks):
        xc.kv["midino"] = "0x04"
        xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
        xc.kv["group"] = f"[Channel{i + 1}]"
        xc.kv["description"] = gen_description("M3", "TRIM", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "parameter3"
    for i in range(num_decks):
        xc.kv["midino"] = "0x07"
        xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
        xc.kv["group"] = f"[EqualizerRack1_[Channel{i + 1}]_Effect1]"
        xc.kv["description"] = gen_description("M4", "EQ Hi", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "parameter2"
    for i in range(num_decks):
        xc.kv["midino"] = "0x0B"
        xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
        xc.kv["group"] = f"[EqualizerRack1_[Channel{i + 1}]_Effect1]"
        xc.kv["description"] = gen_description("M5", "EQ Mid", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "parameter1"
    for i in range(num_decks):
        xc.kv["midino"] = "0x0F"
        xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
        xc.kv["group"] = f"[EqualizerRack1_[Channel{i + 1}]_Effect1]"
        xc.kv["description"] = gen_description("M6", "EQ Lo", i + 1, "normal")
        xc.kv["status"] = hexfmt(int("0xB0", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = "headMix"
    xc.kv["group"] = "[Master]"
    xc.kv["description"] = "M12 HEADPHONES MIXING - rotate - Monitor Balance"
    xc.kv["status"] = "0xB6"
    xc.kv["midino"] = "0x0C"
    xc.kv["options"] = "<FourteenBitCC/>"
    xc.print(il, "control", entries)

    xc.kv["key"] = "headGain"
    xc.kv["group"] = "[Master]"
    xc.kv["description"] = "M13 HEADPHONES Level - rotate - Monitor Balance"
    xc.kv["status"] = "0xB6"
    xc.kv["midino"] = "0x0D"
    xc.kv["options"] = "<FourteenBitCC/>"
    xc.print(il, "control", entries)

    # Color FX (Sound Color FX) knob - one per channel, all on status 0xB6.
    # CC numbers observed from hardware (14-bit pairs, MSB+0x20=LSB):
    #   CH1: MSB=0x17, CH2: MSB=0x18, CH3: MSB=0x19, CH4: MSB=0x1A
    # Formula: MSB = 0x17 + i  (i=0 for CH1)
    xc.kv["key"] = "super1"
    xc.kv["status"] = "0xB6"
    xc.kv["options"] = "<FourteenBitCC/><soft_takeover/>"
    for i in range(num_decks):
        xc.kv["description"] = f"Color FX knob - Channel {i + 1}"
        xc.kv["group"] = f"[QuickEffectRack1_[Channel{i + 1}]]"
        xc.kv["midino"] = hexfmt(0x17 + i)
        xc.print(il, "control", entries)

    xc.kv["group"] = "[Master]"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["status"] = "0x96"
    xc.kv["description"] = "Color FX ON/OFF - toggle Sound Color FX on all channels"
    xc.kv["key"] = f"{prefix}.colorFxOnOff"
    xc.kv["midino"] = "0x00"
    xc.print(il, "control", entries)

    xc.kv["description"] = "Color FX SET +SHIFT - cycle Color FX preset on all channels"
    xc.kv["key"] = f"{prefix}.colorFxSet"
    xc.kv["midino"] = "0x08"
    xc.print(il, "control", entries)

    xc.kv["group"] = "[EffectRack1_EffectUnit1]"
    xc.kv["description"] = "F5 BEAT FX SELECT - rotate to change effect"
    xc.kv["key"] = f"{prefix}.fxSelectAbsolute"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["group"] = "[EffectRack1_EffectUnit1]"
    xc.kv["status"] = "0x94"
    for i in range(14):
        xc.kv["midino"] = hexfmt(int("0x20", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["description"] = (
        "F6 BEAT FX CH SELECT - Select target deck, samplers (SP) or master"
    )
    xc.kv["key"] = f"{prefix}.fxChannelSelect"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["status"] = "0x94"
    for i in range(12):
        xc.kv["midino"] = hexfmt(int("0x10", 16) + i)
        xc.print(il, "control", entries)

    xc.kv["key"] = f"{prefix}.levelDepthDirect"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["status"] = "0xB4"
    for midino, label in [("0x02", "F7 BEAT FX LEVEL/DEPTH - MSB"), ("0x22", "F7 BEAT FX LEVEL/DEPTH - LSB")]:
        xc.kv["description"] = label
        xc.kv["midino"] = midino
        xc.print(il, "control", entries)

    for midino, label, fn in [
        ("0x4A", "F3 BEAT LEFT - Step beat division down", "beatLeft"),
        ("0x4B", "F4 BEAT RIGHT - Step beat division up", "beatRight"),
    ]:
        xc.kv["description"] = label
        xc.kv["key"] = f"{prefix}.{fn}"
        xc.kv["options"] = "<Script-Binding/>"
        xc.kv["status"] = "0x94"
        xc.kv["midino"] = midino
        xc.print(il, "control", entries)

    xc.kv["description"] = "F8 BEAT FX ON/OFF - Toggle effect on/off"
    xc.kv["key"] = f"{prefix}.beatFxOnOff"
    xc.kv["options"] = "<Script-Binding/>"
    xc.kv["status"] = "0x94"
    xc.kv["midino"] = "0x47"
    xc.print(il, "control", entries)

    xc.kv["description"] = "F8 BEAT FX ON/OFF +SHIFT (Release FX) - force-disable Beat FX"
    xc.kv["key"] = f"{prefix}.beatFxRelease"
    xc.kv["midino"] = "0x43"
    xc.print(il, "control", entries)


def section_pads(xc, num_decks):
    il = 2
    xc.comment(il, "control", "<!--")
    xc.comment(il, "control", "**")
    xc.comment(il, "control", "** Performance pads: Hot Cue, Beat Jump, Sampler")
    xc.comment(il, "control", "**  Deck 1: status 0x97 (normal) / 0x98 (shift)")
    xc.comment(il, "control", "**  Deck 2: status 0x99 (normal) / 0x9A (shift)")
    xc.comment(il, "control", "**  Decks 3/4: MIDI not yet confirmed, skipped")
    xc.comment(il, "control", "-->")

    entries = ["description", "group", "key", "status", "midino", "options"]
    xc.kv["options"] = "<Script-Binding/>"

    pad_modes = [
        ("Hot Cue",   f"{prefix}.hotcuePadInput",   0x00),
        ("Beat Jump", f"{prefix}.beatjumpPadInput",  0x20),
        ("Sampler",   f"{prefix}.samplerPadInput",   0x30),
        ("Beat Loop", f"{prefix}.beatloopPadInput",  0x60),
    ]
    # (deck_num, normal_status, shift_status)
    pad_decks = [(1, 0x97, 0x98), (2, 0x99, 0x9A)]

    for mode_label, key_fn, note_base in pad_modes:
        xc.kv["key"] = key_fn
        for deck_num, st_norm, st_shift in pad_decks:
            xc.kv["group"] = f"[Channel{deck_num}]"
            for st, shift_label in [(st_norm, "normal"), (st_shift, "shift")]:
                xc.kv["status"] = hexfmt(st)
                for pad in range(8):
                    xc.kv["description"] = f"{mode_label} pad {pad + 1} - Deck {deck_num} - {shift_label}"
                    xc.kv["midino"] = hexfmt(note_base + pad)
                    xc.print(il, "control", entries)


def main():
    xc = XmlConfig()
    num_decks = 4

    section_browsing(xc, num_decks)
    section_deck(xc, num_decks)
    section_mixer(xc, num_decks)
    section_pads(xc, num_decks)

    section_header()
    xc.print_section(2, "control")
    xc.print_section(2, "output")
    section_footer()


if __name__ == "__main__":
    main()

#            <control>
#                <description>D1 Play/Pause - Deck 1 - normal</description>
#                <group>[Channel1]</group>
#                <key>PioneerDDJGRV6.scanEffects</key>
#               <status>0x90</status>
#                <midino>0x0B</midino>
#                <options><Script-Binding/></options>
#            </control>
