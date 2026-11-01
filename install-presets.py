#!/usr/bin/env python3
"""Install the DDJ-GRV6 Beat FX and Color FX chain presets into a Mixxx settings folder.

The Beat FX presets are put first in Mixxx's preset list, so F5 knob position N
is preset index N + 1 (index 0 is Mixxx's empty '---' preset). The mapping
selects presets by that index. Color FX presets go first in the QuickEffect list.

Base templates in presets/base/ are generated from Mixxx's own effect manifests,
so every parameter is present in the order Mixxx expects.
"""

import argparse
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent / "presets" / "base"

# (preset name, effect id without "org.mixxx.effects.", parameter overrides)
BEAT_FX = [
    ("GRV6 01 Delay", "echo", {"feedback_amount": 0.0, "send_amount": 1.0}),
    ("GRV6 02 Echo", "echo", {"feedback_amount": 0.6, "send_amount": 1.0}),
    ("GRV6 03 LC Echo", "lowcutecho", {"feedback_amount": 0.6, "send_amount": 1.0}),
    ("GRV6 04 Spiral", "phaser", {"depth": 1.0, "feedback": 0.6}),
    ("GRV6 05 Helix", "flanger", {"mix": 1.0, "regen": 0.6}),
    ("GRV6 06 Reverb", "reverb", {"send_amount": 1.0, "decay": 0.6}),
    ("GRV6 07 Flanger", "flanger", {"mix": 1.0}),
    ("GRV6 08 Phaser", "phaser", {"depth": 1.0}),
    ("GRV6 09 Filter", "filter", {"hpf": 800.0, "q": 2.0}),
    ("GRV6 10 Trans", "tremolo", {"depth": 1.0, "waveform": 0.005}),
    ("GRV6 11 Pitch", "pitchshift", {"pitch": 0.5}),
    ("GRV6 12 Roll", "roll", {}),
    ("GRV6 13 Mobius Up", "tremolo", {"depth": 0.6, "waveform": 1.0}),
    ("GRV6 14 Mobius Down", "tremolo", {"depth": 0.6, "waveform": 1.0}),
]

# Color FX run from the Color FX knob (QuickEffect super knob). Center = off,
# turning either way adds the effect, like on Pioneer hardware.
COLOR_FX = [
    ("GRV6 Color Filter", "filter", {}),
    ("GRV6 Color Dub Echo", "echo", {"feedback_amount": 0.7}),
    ("GRV6 Color Reverb", "reverb", {"decay": 0.7}),
    ("GRV6 Color Noise", "whitenoise", {}),
]


def fmt(value):
    return f"{value:g}"


def build_preset(name, effect, overrides, beat_fx):
    tree = ET.parse(BASE_DIR / f"org.mixxx.effects.{effect}.xml")
    root = tree.getroot()
    root.find("Name").text = name
    params = {p.findtext("Id"): p for p in root.iter("Parameter")}
    unknown = set(overrides) - set(params)
    if unknown:
        sys.exit(f"{name}: unknown parameters {sorted(unknown)}")
    for pid, value in overrides.items():
        params[pid].find("Value").text = fmt(value)
    for param in params.values():
        link = param.find("LinkType")
        if beat_fx:
            # Level comes from the unit mix knob (F7), so keep values fixed.
            link.text = "NONE"
        elif link.text == "LINKED":
            link.text = "LINKED_LEFT_RIGHT"
    if not beat_fx and effect != "filter":
        root.find("SuperParameterValue").text = "0.5"
        root.find(".//MetaParameterValue").text = "0.5"
    ET.indent(tree, " ")
    return tree


def ordered_list(parent, tag, first, rest):
    element = parent.find(tag)
    if element is None:
        element = ET.SubElement(parent, tag)
    existing = [e.text for e in element.findall("ChainPresetName")]
    for child in list(element):
        element.remove(child)
    names = first + [n for n in existing + rest if n not in first]
    seen = set()
    for n in names:
        if n and n not in seen:
            seen.add(n)
            ET.SubElement(element, "ChainPresetName").text = n


def update_effects_xml(settings, beat_names, color_names, chains_dir):
    path = settings / "effects.xml"
    if path.exists():
        shutil.copy2(path, path.with_suffix(".xml.bak"))
        tree = ET.parse(path)
        root = tree.getroot()
    else:
        root = ET.Element("MixxxEffects")
        ET.SubElement(root, "SchemaVersion").text = "0"
        tree = ET.ElementTree(root)
    # Every preset file must be listed, otherwise Mixxx prepends unlisted ones
    # and the Beat FX presets would no longer start at index 1.
    all_files = sorted(
        ET.parse(f).getroot().findtext("Name") or f.stem for f in chains_dir.glob("*.xml")
    )
    ordered_list(root, "ChainPresetList", beat_names, all_files)
    ordered_list(root, "QuickEffectPresetList", color_names, [])
    ET.indent(tree, " ")
    tree.write(path, encoding="utf-8", xml_declaration=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--settings",
        type=Path,
        default=Path.home() / ".mixxx",
        help="Mixxx settings folder (default: ~/.mixxx, use ~/.mixxx-dev for the custom build)",
    )
    args = parser.parse_args()
    settings = args.settings.expanduser()

    if subprocess.run(["pgrep", "-x", "mixxx"], capture_output=True).returncode == 0:
        sys.exit("Mixxx is running. Close it first, it overwrites effects.xml on exit.")

    chains_dir = settings / "effects" / "chains"
    chains_dir.mkdir(parents=True, exist_ok=True)
    for group, beat_fx in ((BEAT_FX, True), (COLOR_FX, False)):
        for name, effect, overrides in group:
            build_preset(name, effect, overrides, beat_fx).write(
                chains_dir / f"{name}.xml", encoding="utf-8", xml_declaration=True
            )

    beat_names = [n for n, _, _ in BEAT_FX]
    color_names = [n for n, _, _ in COLOR_FX]
    update_effects_xml(settings, beat_names, color_names, chains_dir)
    print(f"Installed {len(beat_names)} Beat FX and {len(color_names)} Color FX presets into {settings}")
    print("LC Echo and Roll need the custom Mixxx build (github.com/inql/mixxx, feature/grv6-effects).")


if __name__ == "__main__":
    main()
