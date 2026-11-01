/*
 * JS for the Pioneer DDJ GRV6 DJ Controller
 * very experimental so far.
 *
 */

var PioneerDDJGRV6 = {};

PioneerDDJGRV6.lights = {
  beatFx: {
    status: 0x94,
    data1: 0x47,
  },
  shiftBeatFx: {
    status: 0x94,
    data1: 0x43,
  },
};

// Current F5 position (0-13); -1 until known from the loaded preset or a knob move.
PioneerDDJGRV6.currentFxPos = -1;

// Global object for timer IDs (keyed by group/channel, then control)
PioneerDDJGRV6.timers = {};

// Jog wheel constants
PioneerDDJGRV6.alpha = 1.0 / 8;
PioneerDDJGRV6.beta = PioneerDDJGRV6.alpha / 32;

// Multiplier for fast seek through track using SHIFT+JOGWHEEL
PioneerDDJGRV6.fastSeekScale = 150;
PioneerDDJGRV6.bendScale = 0.8;

// Jog wheel loop adjust - 4 channels
PioneerDDJGRV6.loopAdjustIn = [false, false, false, false];
PioneerDDJGRV6.loopAdjustOut = [false, false, false, false];
PioneerDDJGRV6.loopAdjustMultiply = 50;

// Tempo range button cycles through these values (Phase 7)
PioneerDDJGRV6.tempoRanges = [0.06, 0.1, 0.16, 0.25];

// Beatjump pad sizes (beatjump_size values) — used in Phase 6 performance pads
PioneerDDJGRV6.beatjumpSizeForPad = {
  0x20: -1, // PAD 1
  0x21: 1,  // PAD 2
  0x22: -2, // PAD 3
  0x23: 2,  // PAD 4
  0x24: -4, // PAD 5
  0x25: 4,  // PAD 6
  0x26: -8, // PAD 7
  0x27: 8,  // PAD 8
};

// Used for tempo slider 14-bit MSB buffering
PioneerDDJGRV6.highResMSB = {
  "[Channel1]": {},
  "[Channel2]": {},
  "[Channel3]": {},
  "[Channel4]": {},
};

// Jog wheel LED: seconds per full rotation at 33.33 rpm (precomputed, used on every playposition event)
PioneerDDJGRV6.jogSecondsPerRotation = 60 / 33.33;

// Play button: shift action is reverseroll (momentary push), not reverse (toggle)
PioneerDDJGRV6.PlayButton = function(options) {
    components.PlayButton.call(this, options);
};
PioneerDDJGRV6.PlayButton.prototype = Object.create(components.PlayButton.prototype);
PioneerDDJGRV6.PlayButton.prototype.constructor = PioneerDDJGRV6.PlayButton;
PioneerDDJGRV6.PlayButton.prototype.shift = function() {
    this.inKey = "reverseroll";
    this.type = components.Button.prototype.types.push;
};
PioneerDDJGRV6.PlayButton.prototype.unshift = function() {
    this.inKey = "play";
    this.type = components.Button.prototype.types.toggle;
};

// Cue button: shift action is start_play (not start_stop)
PioneerDDJGRV6.CueButton = function(options) {
    components.CueButton.call(this, options);
};
PioneerDDJGRV6.CueButton.prototype = Object.create(components.CueButton.prototype);
PioneerDDJGRV6.CueButton.prototype.constructor = PioneerDDJGRV6.CueButton;
PioneerDDJGRV6.CueButton.prototype.shift = function() {
    this.inKey = "start_play";
};

// Jog wheel Component. Extends JogWheelBasic with:
//   - Corrected inValueScale (our hardware: >64 = forward, <64 = backward)
//   - Loop adjust mode (wheel moves loop start/end instead of scratch/bend)
//   - inputTouch skips scratch enable while loop adjust is active
PioneerDDJGRV6.DDJJogWheel = function(options) {
    components.JogWheelBasic.call(this, options);
};
PioneerDDJGRV6.DDJJogWheel.prototype = Object.create(components.JogWheelBasic.prototype);
PioneerDDJGRV6.DDJJogWheel.prototype.constructor = PioneerDDJGRV6.DDJJogWheel;

// Hardware sends >64 for clockwise (forward); JogWheelBasic default is inverted.
PioneerDDJGRV6.DDJJogWheel.prototype.inValueScale = function(value) {
    return value - 64;
};

PioneerDDJGRV6.DDJJogWheel.prototype.inputWheel = function(channel, _control, value) {
    var delta = this.inValueScale(value);
    var loopEnabled = engine.getValue(this.group, "loop_enabled");
    if (loopEnabled > 0) {
        if (PioneerDDJGRV6.loopAdjustIn[channel]) {
            engine.setValue(this.group, "loop_start_position",
                delta * PioneerDDJGRV6.loopAdjustMultiply +
                engine.getValue(this.group, "loop_start_position"));
            return;
        }
        if (PioneerDDJGRV6.loopAdjustOut[channel]) {
            engine.setValue(this.group, "loop_end_position",
                delta * PioneerDDJGRV6.loopAdjustMultiply +
                engine.getValue(this.group, "loop_end_position"));
            return;
        }
    }
    if (engine.isScratching(this.deck)) {
        engine.scratchTick(this.deck, delta);
    } else {
        this.inSetValue(delta * PioneerDDJGRV6.bendScale);
    }
};

PioneerDDJGRV6.DDJJogWheel.prototype.inputTouch = function(channel, control, value, status, group) {
    if (PioneerDDJGRV6.loopAdjustIn[channel] || PioneerDDJGRV6.loopAdjustOut[channel]) {
        return;
    }
    components.JogWheelBasic.prototype.inputTouch.call(this, channel, control, value, status, group);
};

// Momentary beat-jump button: triggers a signed-beat jump on press.
// No LED state to track — beatjump is a fire-and-forget action.
PioneerDDJGRV6.BeatJumpButton = function(options) {
    this.jumpSize = options.jumpSize;
    components.Button.call(this, options);
};
PioneerDDJGRV6.BeatJumpButton.prototype = Object.create(components.Button.prototype);
PioneerDDJGRV6.BeatJumpButton.prototype.constructor = PioneerDDJGRV6.BeatJumpButton;
PioneerDDJGRV6.BeatJumpButton.prototype.input = function(channel, control, value, status, group) {
    if (value === 0x7f) {
        engine.setValue(this.group, "beatjump", this.jumpSize);
    }
};

// Beat loop button: toggles a loop of a fixed beat size at the current position.
// LED tracks beatloop_N_enabled — lit when a loop of exactly this size is active.
// Beat Loop pad note base: 0x60 (hardware ch 0x97/0x99, same status as other pad modes).
PioneerDDJGRV6.beatloopSizes = [0.25, 0.5, 1, 2, 4, 8, 16, 32];

PioneerDDJGRV6.BeatloopButton = function(options) {
    this.loopSize = options.loopSize;
    components.Button.call(this, options);
    var self = this;
    engine.makeConnection(this.group, "beatloop_" + this.loopSize + "_enabled", function(val) {
        self.send(val > 0 ? 0x7f : 0x00);
    });
};
PioneerDDJGRV6.BeatloopButton.prototype = Object.create(components.Button.prototype);
PioneerDDJGRV6.BeatloopButton.prototype.constructor = PioneerDDJGRV6.BeatloopButton;
PioneerDDJGRV6.BeatloopButton.prototype.input = function(channel, control, value, status, group) {
    if (value === 0x7f) {
        engine.setValue(this.group, "beatloop_" + this.loopSize + "_toggle", 1);
    }
};

// Deck class: wires up play, cue, sync, jog wheel, and performance pads as Components
PioneerDDJGRV6.DDJDeck = function(deckNumber) {
    components.Deck.call(this, deckNumber);
    var ch = deckNumber - 1;
    var st = 0x90 + ch;

    this.playButton = new PioneerDDJGRV6.PlayButton({
        midi: [st, 0x0B],
        group: this.currentDeck,
    });

    this.cueButton = new PioneerDDJGRV6.CueButton({
        midi: [st, 0x0C],
        group: this.currentDeck,
    });

    this.syncButton = new components.SyncButton({
        midi: [st, 0x58],
        group: this.currentDeck,
        sendShifted: true,
        shiftControl: true,
        shiftOffset: 4,  // also updates LED at 0x5C (shift-state alias)
    });

    this.jogWheel = new PioneerDDJGRV6.DDJJogWheel({
        deck: deckNumber,
        wheelResolution: 720,
        alpha: PioneerDDJGRV6.alpha,
        beta: PioneerDDJGRV6.beta,
        group: this.currentDeck,
    });

    // Performance pads — Deck 1: status 0x97 (normal) / 0x98 (shift)
    //                     Deck 2: status 0x99 (normal) / 0x9A (shift)
    //                     Decks 3/4: MIDI not yet confirmed
    var padStatus = deckNumber === 1 ? 0x97 : deckNumber === 2 ? 0x99 : null;
    var samplerBase = deckNumber === 1 ? 1 : deckNumber === 2 ? 9 : null;
    if (padStatus !== null) {
        this.hotcueButtons = [];
        this.beatjumpButtons = [];
        this.samplerButtons = [];
        this.beatloopButtons = [];
        for (var pad = 0; pad < 8; pad++) {
            this.hotcueButtons.push(new components.HotcueButton({
                number: pad + 1,
                midi: [padStatus, pad],
                group: this.currentDeck,
            }));
            this.beatjumpButtons.push(new PioneerDDJGRV6.BeatJumpButton({
                jumpSize: PioneerDDJGRV6.beatjumpSizeForPad[0x20 + pad],
                midi: [padStatus, 0x20 + pad],
                group: this.currentDeck,
            }));
            // SamplerButton sets this.group = "[SamplerN]" internally — do not pass group.
            this.samplerButtons.push(new components.SamplerButton({
                number: samplerBase + pad,
                midi: [padStatus, 0x30 + pad],
            }));
            this.beatloopButtons.push(new PioneerDDJGRV6.BeatloopButton({
                loopSize: PioneerDDJGRV6.beatloopSizes[pad],
                midi: [padStatus, 0x60 + pad],
                group: this.currentDeck,
            }));
        }
    }
};
PioneerDDJGRV6.DDJDeck.prototype = Object.create(components.Deck.prototype);
PioneerDDJGRV6.DDJDeck.prototype.constructor = PioneerDDJGRV6.DDJDeck;

// One deck instance per hardware channel (index 0 = Channel1 .. index 3 = Channel4).
// Populated in init() so that the components library is guaranteed to be loaded.
PioneerDDJGRV6.decks = [];

PioneerDDJGRV6.trackLoadedLED = function (value, group, _control) {
  midi.sendShortMsg(
    0x9f,
    group.match(script.channelRegEx)[1] - 1,
    value > 0 ? 0x7f : 0x00,
  );
};

PioneerDDJGRV6.toggleLight = function (midiIn, active) {
  midi.sendShortMsg(midiIn.status, midiIn.data1, active ? 0x7f : 0);
};

PioneerDDJGRV6.LightOff = function () {
  for (var i = 0; i < 4; i++) {
    midi.sendShortMsg(0xb0 + i, 0x02, 0x00);
    midi.sendShortMsg(0x90 + i, 0x54, 0x00); // headphone (CUE) indicator
    midi.sendShortMsg(0x90 + i, 0x58, 0x00); // beat sync LED
  }

  // turn off all Sampler LEDs
  for (var i = 0; i <= 7; ++i) {
    midi.sendShortMsg(0x97, 0x30 + i, 0x00); // Deck 1 pads
    midi.sendShortMsg(0x98, 0x30 + i, 0x00); // Deck 1 pads with SHIFT
    midi.sendShortMsg(0x99, 0x30 + i, 0x00); // Deck 2 pads
    midi.sendShortMsg(0x9a, 0x30 + i, 0x00); // Deck 2 pads with SHIFT
  }
  // turn off all Hotcue LEDs
  for (var i = 0; i <= 7; ++i) {
    midi.sendShortMsg(0x97, 0x00 + i, 0x00); // Deck 1 pads
    midi.sendShortMsg(0x98, 0x00 + i, 0x00); // Deck 1 pads with SHIFT
    midi.sendShortMsg(0x99, 0x00 + i, 0x00); // Deck 2 pads
    midi.sendShortMsg(0x9a, 0x00 + i, 0x00); // Deck 2 pads with SHIFT
  }

  // turn off loop in/out and reloop lights for all 4 decks
  for (var i = 0; i < 4; i++) {
    PioneerDDJGRV6.setLoopButtonLights(0x90 + i, 0x00);
    PioneerDDJGRV6.setReloopLight(0x90 + i, 0x00);
  }

  PioneerDDJGRV6.toggleLight(PioneerDDJGRV6.lights.beatFx, false);
  PioneerDDJGRV6.toggleLight(PioneerDDJGRV6.lights.shiftBeatFx, false);
  midi.sendShortMsg(0x96, 0x00, 0x00);

  // F6 Beat FX CH SELECT LEDs
  [0x10, 0x11, 0x12, 0x13, 0x14, 0x16].forEach(function(n) {
    midi.sendShortMsg(0x94, n, 0x00);
  });

  // F9 Beat Indicator LEDs
  midi.sendShortMsg(0xb4, 0x64, 0x00);
};


PioneerDDJGRV6.init = function () {
  console.log("Pioneer DDJ-GRV6: init() starting...");

  // Create Components JS deck instances (1-based deck numbers).
  for (var di = 1; di <= 4; di++) {
    PioneerDDJGRV6.decks[di - 1] = new PioneerDDJGRV6.DDJDeck(di);
  }

  engine.softTakeover("[EffectRack1_EffectUnit1_Effect1]", "meta", true);
  engine.softTakeover("[EffectRack1_EffectUnit1_Effect2]", "meta", true);
  engine.softTakeover("[EffectRack1_EffectUnit1_Effect3]", "meta", true);
  engine.softTakeover("[EffectRack1_EffectUnit1]", "mix", true);

  engine.setValue("[EffectRack1_EffectUnit1]", "show_focus", 1);
  PioneerDDJGRV6.LightOff();

  // Pick up the presets Mixxx restored from the last session.
  var beatPos = engine.getValue("[EffectRack1_EffectUnit1]", "loaded_chain_preset") - 1;
  if (beatPos >= 0 && beatPos < PioneerDDJGRV6.beatFxPresetCount) {
    PioneerDDJGRV6.currentFxPos = beatPos;
  }
  var colorPos = engine.getValue("[QuickEffectRack1_[Channel1]]", "loaded_chain_preset") - 1;
  if (colorPos >= 0 && colorPos < PioneerDDJGRV6.colorFxCount) {
    PioneerDDJGRV6.colorFxIndex = colorPos;
  }
  PioneerDDJGRV6.applyBeatFraction();

  // Re-send F9 after a short delay: the USB device resets during Mixxx init
  // (visible as "not open for output" warnings in the log), wiping all LEDs.
  // CO-connected LEDs recover automatically; F9 needs an explicit re-send.
  engine.beginTimer(1500, function () {
    PioneerDDJGRV6.applyBeatFraction();
  }, true);

  // Ensure enough sampler slots exist for all SamplerButton instances.
  const samplerCount = 16;
  if (engine.getValue("[App]", "num_samplers") < samplerCount) {
    engine.setValue("[App]", "num_samplers", samplerCount);
  }

  for (var i = 1; i <= 4; i++) {
    var group = "[Channel" + i + "]";
    var deckIdx = i - 1;

    engine.softTakeover(group, "rate", true);
    engine.makeUnbufferedConnection(group, "vu_meter", PioneerDDJGRV6.vuMeterUpdate);
    engine.makeConnection(group, "track_loaded", PioneerDDJGRV6.trackLoadedLED);
    engine.makeConnection(group, "playposition", PioneerDDJGRV6.jogWheelLED);
    engine.makeConnection(group, "loop_enabled", PioneerDDJGRV6.loopToggle);

    // Hardware Resets (MIDI Status 0x90-0x93, 0xB0-0xB3)
    midi.sendShortMsg(0x90 + deckIdx, 0x3f, 0x40); // Jog LED
    midi.sendShortMsg(0xb0 + deckIdx, 0x3f, 0x7f); // Brightness
    midi.sendShortMsg(0xb0 + deckIdx, 0x0c, 0x7f); // Alt Brightness

    engine.trigger(group, "playposition");
    engine.trigger(group, "vu_meter");
  }

  PioneerDDJGRV6.setLoopButtonLights(0x90, 0x7f);
  PioneerDDJGRV6.setLoopButtonLights(0x91, 0x7f);
  midi.sendShortMsg(0x9f, 0x00, 0x7f); // Startup Animation Deck 1
  midi.sendShortMsg(0x9f, 0x01, 0x7f); // Startup Animation Deck 2

  engine.makeConnection(
    "[EffectRack1_EffectUnit1]",
    "enabled",
    PioneerDDJGRV6.updateFxLed,
  );

  // TODO: 2x check
  midi.sendSysexMsg([
    0xf0, 0x00, 0x20, 0x7e, 0x03, 0x00, 0x00, 0x01, 0x00, 0x00, 0xf7,
  ]);
  midi.sendSysexMsg(
    [0xf0, 0x00, 0x40, 0x05, 0x00, 0x00, 0x02, 0x06, 0x00, 0x03, 0x01, 0xf7],
    12,
  );

  engine.makeConnection(
    "[QuickEffectRack1_[Channel1]]",
    "enabled",
    PioneerDDJGRV6.colorFxLed,
  );

  // Reset FX to disabled at startup so LEDs are off and state is predictable.
  // Color FX knobs reset to 0.5 (center = no effect); soft_takeover in XML then requires
  // the physical knob to sweep through center before it takes effect.
  engine.setValue("[EffectRack1_EffectUnit1]", "enabled", 0);
  for (var fi = 1; fi <= 4; fi++) {
    var colorFxG = "[QuickEffectRack1_[Channel" + fi + "]]";
    engine.setValue(colorFxG, "enabled", 0);
    engine.setValue(colorFxG, "super1", 0.5);
  }
  PioneerDDJGRV6.updateFxLed(0);
  PioneerDDJGRV6.colorFxLed(0);

  console.log("Pioneer DDJ-GRV6: Initialization complete.");
};

//
// Channel level lights
//

PioneerDDJGRV6.vuMeterUpdate = function (value, group) {
  const newVal = value * 150;

  switch (group) {
    case "[Channel1]":
      midi.sendShortMsg(0xb0, 0x02, newVal);
      break;

    case "[Channel2]":
      midi.sendShortMsg(0xb1, 0x02, newVal);
      break;

    case "[Channel3]":
      midi.sendShortMsg(0xb2, 0x02, newVal);
      break;

    case "[Channel4]":
      midi.sendShortMsg(0xb3, 0x02, newVal);
      break;
  }
};

//
// Effects
//

//
// Loop IN/OUT ADJUST
//

PioneerDDJGRV6.toggleLoopAdjustIn = function (
  channel,
  _control,
  value,
  _status,
  group,
) {
  if (value === 0 || engine.getValue(group, "loop_enabled") === 0) {
    return;
  }
  PioneerDDJGRV6.loopAdjustIn[channel] = !PioneerDDJGRV6.loopAdjustIn[channel];
  PioneerDDJGRV6.loopAdjustOut[channel] = false;
};

PioneerDDJGRV6.toggleLoopAdjustOut = function (
  channel,
  _control,
  value,
  _status,
  group,
) {
  if (value === 0 || engine.getValue(group, "loop_enabled") === 0) {
    return;
  }
  PioneerDDJGRV6.loopAdjustOut[channel] =
    !PioneerDDJGRV6.loopAdjustOut[channel];
  PioneerDDJGRV6.loopAdjustIn[channel] = false;
};

// Two signals are sent here so that the light stays lit/unlit in its shift state too
PioneerDDJGRV6.setReloopLight = function (status, value) {
  midi.sendShortMsg(status, 0x4d, value);
  midi.sendShortMsg(status, 0x50, value);
};

PioneerDDJGRV6.setLoopButtonLights = function (status, value) {
  [0x10, 0x11, 0x4e, 0x4c].forEach(function (control) {
    midi.sendShortMsg(status, control, value);
  });
};

PioneerDDJGRV6.startLoopLightsBlink = function (
  channel,
  control,
  status,
  group,
) {
  var blink = 0x7f;

  PioneerDDJGRV6.stopLoopLightsBlink(group, control, status);

  PioneerDDJGRV6.timers[group][control] = engine.beginTimer(500, () => {
    blink = 0x7f - blink;

    if (PioneerDDJGRV6.loopAdjustOut[channel]) {
      midi.sendShortMsg(status, 0x10, 0x00);
      midi.sendShortMsg(status, 0x4c, 0x00);
    } else {
      midi.sendShortMsg(status, 0x10, blink);
      midi.sendShortMsg(status, 0x4c, blink);
    }

    if (PioneerDDJGRV6.loopAdjustIn[channel]) {
      midi.sendShortMsg(status, 0x11, 0x00);
      midi.sendShortMsg(status, 0x4e, 0x00);
    } else {
      midi.sendShortMsg(status, 0x11, blink);
      midi.sendShortMsg(status, 0x4e, blink);
    }
  });
};

PioneerDDJGRV6.stopLoopLightsBlink = function (group, control, status) {
  PioneerDDJGRV6.timers[group] = PioneerDDJGRV6.timers[group] || {};

  if (PioneerDDJGRV6.timers[group][control] !== undefined) {
    engine.stopTimer(PioneerDDJGRV6.timers[group][control]);
  }
  PioneerDDJGRV6.timers[group][control] = undefined;
  PioneerDDJGRV6.setLoopButtonLights(status, 0x7f);
};

PioneerDDJGRV6.loopToggle = function (value, group, control) {
  const channel = script.deckFromGroup(group) - 1;
  const status = 0x90 + channel;

  PioneerDDJGRV6.setReloopLight(status, value ? 0x7f : 0x00);

  if (value) {
    PioneerDDJGRV6.startLoopLightsBlink(channel, control, status, group);
  } else {
    PioneerDDJGRV6.stopLoopLightsBlink(group, control, status);
    PioneerDDJGRV6.loopAdjustIn[channel] = false;
    PioneerDDJGRV6.loopAdjustOut[channel] = false;
  }
};

//
// Jog wheels
//

PioneerDDJGRV6.jogSearch = function (
  _channel,
  _control,
  value,
  _status,
  group,
) {
  const newVal = (value - 64) * PioneerDDJGRV6.fastSeekScale;
  engine.setValue(group, "jog", newVal);
};

//
// Shift button
//

PioneerDDJGRV6.shiftPressed = function (
  channel,
  _control,
  value,
  _status,
  _group,
) {
  var deck = PioneerDDJGRV6.decks[channel];
  if (deck) {
    if (value === 0x7f) {
      deck.shift();
    } else {
      deck.unshift();
    }
  }
};

PioneerDDJGRV6.playButtonInput = function (channel, control, value, status, group) {
  PioneerDDJGRV6.decks[channel].playButton.input(channel, control, value, status, group);
};

PioneerDDJGRV6.cueButtonInput = function (channel, control, value, status, group) {
  PioneerDDJGRV6.decks[channel].cueButton.input(channel, control, value, status, group);
};

PioneerDDJGRV6.syncButtonInput = function (channel, control, value, status, group) {
  PioneerDDJGRV6.decks[channel].syncButton.input(channel, control, value, status, group);
};

PioneerDDJGRV6.jogWheelInput = function (channel, control, value, status, group) {
  PioneerDDJGRV6.decks[channel].jogWheel.inputWheel(channel, control, value, status, group);
};

PioneerDDJGRV6.jogTouchInput = function (channel, control, value, status, group) {
  PioneerDDJGRV6.decks[channel].jogWheel.inputTouch(channel, control, value, status, group);
};

//
// Tempo sliders
//
// The tempo option in Mixxx's deck preferences determines whether down/up
// increases/decreases the rate. Therefore it must be inverted here so that the
// UI and the control sliders always move in the same direction.
//

PioneerDDJGRV6.tempoSliderMSB = function (
  channel,
  control,
  value,
  status,
  group,
) {
  PioneerDDJGRV6.highResMSB[group].tempoSlider = value;
};

PioneerDDJGRV6.tempoSliderLSB = function (
  channel,
  control,
  value,
  status,
  group,
) {
  const fullValue = (PioneerDDJGRV6.highResMSB[group].tempoSlider << 7) + value;

  engine.setValue(group, "rate", 1 - fullValue / 0x2000);
};

PioneerDDJGRV6.lastJogPos = [-1, -1, -1, -1];

PioneerDDJGRV6.jogWheelLED = function (value, group) {
  var deckIdx = script.deckFromGroup(group) - 1;

  var duration = engine.getValue(group, "duration");
  if (duration <= 0) return;

  var elapsedTime = value * duration;
  var rawPos = (elapsedTime % PioneerDDJGRV6.jogSecondsPerRotation) / PioneerDDJGRV6.jogSecondsPerRotation;
  var ledPos = Math.floor(rawPos * 127);

  if (PioneerDDJGRV6.lastJogPos[deckIdx] !== ledPos) {
    midi.sendShortMsg(0x90 + deckIdx, 0x3f, ledPos);
    PioneerDDJGRV6.lastJogPos[deckIdx] = ledPos;
  }
};

// Shift+MASTER TEMPO: cycle through tempo range presets (6%, 10%, 16%, 25%).
// Finds the current rateRange in the table and steps to the next entry.
PioneerDDJGRV6.tempoRangeButton = function(channel, control, value, status, group) {
    if (value !== 0x7f) return;
    var ranges = PioneerDDJGRV6.tempoRanges;
    var current = engine.getValue(group, "rateRange");
    for (var i = 0; i < ranges.length; i++) {
        if (Math.abs(ranges[i] - current) < 0.001) {
            engine.setValue(group, "rateRange", ranges[(i + 1) % ranges.length]);
            return;
        }
    }
    engine.setValue(group, "rateRange", ranges[0]);
};

// F5: select a Beat FX chain preset by knob position (0x20-0x2D -> 0-13).
// install-presets.py puts the 14 GRV6 presets first in Mixxx's preset list, so
// position N is preset index N + 1 (index 0 is Mixxx's empty '---' preset):
//   0 Delay   1 Echo    2 LC Echo*  3 Spiral (Phaser)  4 Helix (Flanger)
//   5 Reverb  6 Flanger 7 Phaser    8 Filter (static HPF)  9 Trans (Tremolo)
//  10 Pitch  11 Roll*  12 Mobius Up (Tremolo)  13 Mobius Down (Tremolo)
// * needs the custom Mixxx build (github.com/inql/mixxx, feature/grv6-effects).
PioneerDDJGRV6.beatFxPresetCount = 14;

PioneerDDJGRV6.fxSelectAbsolute = function (channel, control, value, status, group) {
  if (value !== 0x7f) return;
  PioneerDDJGRV6.currentFxPos = control - 0x20;
  engine.setValue("[EffectRack1_EffectUnit1]", "loaded_chain_preset",
    PioneerDDJGRV6.currentFxPos + 1);
  // The preset loads on Mixxx's main thread; apply the beat length after it,
  // so the preset's default does not overwrite it.
  engine.beginTimer(50, PioneerDDJGRV6.applyBeatFraction, true);
};

// F6: route the Beat FX unit to a channel, master, or all samplers.
PioneerDDJGRV6.fxChannelSelect = function (
  channel,
  control,
  value,
  status,
  group,
) {
  if (value === 0) {
    return;
  } // ignore button release

  // Map F6 button MIDI notes to Mixxx effect unit routing targets.
  // "sp" is a sentinel handled specially below: Mixxx has no single [Samplers]
  // group, only individual [Sampler1]..[SamplerN], so we route to all of them.
  var midiToTarget = {
    0x10: "[Channel1]",
    0x11: "[Channel2]",
    0x12: "[Channel3]",
    0x13: "[Channel4]",
    0x14: "[Master]",
    0x16: "sp", // SP key: route to all active samplers
  };

  var targetDeck = midiToTarget[control];
  if (!targetDeck) {
    return;
  }

  var channelTargets = [
    "[Channel1]",
    "[Channel2]",
    "[Channel3]",
    "[Channel4]",
    "[Master]",
  ];
  var samplerCount = engine.getValue("[App]", "num_samplers");

  for (var i = 0; i < channelTargets.length; i++) {
    engine.setParameter(group, "group_" + channelTargets[i] + "_enable", 0);
  }
  for (var s = 1; s <= samplerCount; s++) {
    engine.setParameter(group, "group_[Sampler" + s + "]_enable", 0);
  }

  if (targetDeck === "sp") {
    for (var s = 1; s <= samplerCount; s++) {
      engine.setParameter(group, "group_[Sampler" + s + "]_enable", 1);
    }
  } else {
    engine.setParameter(group, "group_" + targetDeck + "_enable", 1);
  }

  [0x10, 0x11, 0x12, 0x13, 0x14, 0x16].forEach(function(n) {
    midi.sendShortMsg(0x94, n, 0x00);
  });
  midi.sendShortMsg(0x94, control, 0x7f);
};

// Performance pad dispatchers: route to the correct deck's button by status byte.
// Status 0x97/0x98 = Deck 1 (normal/shift); 0x99/0x9A = Deck 2 (normal/shift).
PioneerDDJGRV6.hotcuePadInput = function(channel, control, value, status, group) {
    var deckIdx = status <= 0x98 ? 0 : 1;
    var deck = PioneerDDJGRV6.decks[deckIdx];
    if (deck && deck.hotcueButtons) {
        deck.hotcueButtons[control].input(channel, control, value, status, group);
    }
};

PioneerDDJGRV6.beatjumpPadInput = function(channel, control, value, status, group) {
    var deckIdx = status <= 0x98 ? 0 : 1;
    var deck = PioneerDDJGRV6.decks[deckIdx];
    if (deck && deck.beatjumpButtons) {
        deck.beatjumpButtons[control - 0x20].input(channel, control, value, status, group);
    }
};

PioneerDDJGRV6.samplerPadInput = function(channel, control, value, status, group) {
    var deckIdx = status <= 0x98 ? 0 : 1;
    var deck = PioneerDDJGRV6.decks[deckIdx];
    if (deck && deck.samplerButtons) {
        deck.samplerButtons[control - 0x30].input(channel, control, value, status, group);
    }
};

PioneerDDJGRV6.beatloopPadInput = function(channel, control, value, status, group) {
    var deckIdx = status <= 0x98 ? 0 : 1;
    var deck = PioneerDDJGRV6.decks[deckIdx];
    if (deck && deck.beatloopButtons) {
        deck.beatloopButtons[control - 0x60].input(channel, control, value, status, group);
    }
};

// F8 LED: Status 0x94, Data1 0x47, ON=0x7F OFF=0x00 (per official MIDI docs).
PioneerDDJGRV6.updateFxLed = function (value) {
  midi.sendShortMsg(0x94, 0x47, value > 0 ? 0x7f : 0x00);
};

// F2 LED: Status 0x96, Data1 0x00, ON=0x7F OFF=0x00 (per official MIDI docs).
PioneerDDJGRV6.colorFxLed = function (value) {
  midi.sendShortMsg(0x96, 0x00, value > 0 ? 0x7f : 0x00);
};

// M9 MASTER CUE: toggle like Rekordbox. Press once to route master output into the
// headphones (headMix -> +1), press again to restore the previous headMix position.
// LED at 0x96/0x63 follows state.
PioneerDDJGRV6.masterCueOn = false;
PioneerDDJGRV6.masterCuePrevMix = null;

PioneerDDJGRV6.masterCue = function (channel, control, value, status, group) {
  if (value === 0) return;
  PioneerDDJGRV6.masterCueOn = !PioneerDDJGRV6.masterCueOn;
  if (PioneerDDJGRV6.masterCueOn) {
    PioneerDDJGRV6.masterCuePrevMix = engine.getValue("[Master]", "headMix");
    engine.setValue("[Master]", "headMix", 1);
  } else if (PioneerDDJGRV6.masterCuePrevMix !== null) {
    engine.setValue("[Master]", "headMix", PioneerDDJGRV6.masterCuePrevMix);
  }
  midi.sendShortMsg(0x96, 0x63, PioneerDDJGRV6.masterCueOn ? 0x7f : 0x00);
};

// Color FX ON/OFF: toggle QuickEffect enabled on all 4 channels simultaneously.
PioneerDDJGRV6.colorFxOnOff = function (channel, control, value, status, group) {
  if (value === 0) return;
  var newState = engine.getValue("[QuickEffectRack1_[Channel1]]", "enabled") ? 0 : 1;
  for (var i = 1; i <= 4; i++) {
    engine.setValue("[QuickEffectRack1_[Channel" + i + "]]", "enabled", newState);
  }
};

// SHIFT + Color FX: cycle the 4 GRV6 Color FX presets on all channels.
// install-presets.py puts them first in the QuickEffect list (index 1-4):
//   Filter, Dub Echo (Echo), Reverb, Noise (White Noise)
// super1 is reset to 0.5 (center = off); soft takeover on the Color FX knob
// requires sweeping through center before it takes effect.
PioneerDDJGRV6.colorFxCount = 4;
PioneerDDJGRV6.colorFxIndex = 0;

PioneerDDJGRV6.colorFxSet = function (channel, control, value, status, group) {
  if (value === 0) return;
  PioneerDDJGRV6.colorFxIndex = (PioneerDDJGRV6.colorFxIndex + 1) % PioneerDDJGRV6.colorFxCount;
  for (var i = 1; i <= 4; i++) {
    var g = "[QuickEffectRack1_[Channel" + i + "]]";
    engine.setValue(g, "loaded_chain_preset", PioneerDDJGRV6.colorFxIndex + 1);
    engine.setValue(g, "super1", 0.5);
  }
};

// SHIFT + Beat FX ON/OFF (Release FX): force-disable the Beat FX unit.
PioneerDDJGRV6.beatFxRelease = function (channel, control, value, status, group) {
  if (value === 0) return;
  engine.setValue(group, "enabled", 0);
};

// F8: effect on/off
PioneerDDJGRV6.beatFxOnOff = function (channel, control, value, status, group) {
  if (value > 0) {
    var isEnabled = engine.getValue(group, "enabled");
    var newState = isEnabled ? 0 : 1;

    engine.setValue(group, "enabled", newState);

    if (newState === 1) {
      engine.setValue("[EffectRack1_EffectUnit1_Effect1]", "enabled", 1);
      PioneerDDJGRV6.applyBeatFraction();
    }
  }
};

// F7: Beat FX level/depth (14-bit) → unit mix (wet/dry).
// 0 = dry (no effect), 1 = fully wet. Matches Pioneer's Level/Depth behaviour.
// Buffers MSB; writes mix only on LSB arrival.
PioneerDDJGRV6.f7_msb = 0;

PioneerDDJGRV6.levelDepthDirect = function (channel, control, value, status, group) {
  if (control === 0x02) {
    PioneerDDJGRV6.f7_msb = value;
    return;
  }
  if (control !== 0x22) return;
  engine.setValue(group, "mix", ((PioneerDDJGRV6.f7_msb << 7) | value) / 16383);
};

// F3/F4 beat division. Hardware LED labels: 1/4, 1/2, 3/4, 1, 4, 8, 16, 32 beats.
// 1/8 is an extra lower position (F9 value 0x02 makes the 1/4 LED blink).
// 64 is left out: 0x0B does not blink, so it would be an invisible position.
PioneerDDJGRV6.beatValues = [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 4, 8, 16, 32];
// F9 Data2 values from official MIDI doc (CC 0x64 on status 0xB4).
PioneerDDJGRV6.beatF9vals = [0x02, 0x03, 0x04, 0x21, 0x05, 0x07, 0x08, 0x09, 0x0a];
PioneerDDJGRV6.beatIndex = 4; // default: 1 beat

PioneerDDJGRV6.clamp = function (value, min, max) {
  return Math.min(max, Math.max(min, value));
};

// How each Beat FX preset (by F5 position) takes a beat length.
// engine.setValue on parameterN uses the effect's real units, not 0..1.
// Positions without an entry (Reverb, Filter, Pitch) have no time parameter.
PioneerDDJGRV6.echoTime = {
  param: "parameter1", // Echo / LC Echo delay_time, 0..2 beats
  toValue: function (beats) { return PioneerDDJGRV6.clamp(beats, 1 / 8, 2); },
};
PioneerDDJGRV6.flangerTime = {
  param: "parameter1", // Flanger speed, beats per LFO cycle, 1/4..32
  toValue: function (beats) { return PioneerDDJGRV6.clamp(beats, 1 / 4, 32); },
};
PioneerDDJGRV6.phaserTime = {
  param: "parameter1", // Phaser lfo_period, 0..4 beats
  toValue: function (beats) { return PioneerDDJGRV6.clamp(beats, 1 / 4, 4); },
};
PioneerDDJGRV6.tremoloTime = {
  param: "parameter2", // Tremolo rate, cycles per beat, 1/4..8
  toValue: function (beats) { return PioneerDDJGRV6.clamp(1 / beats, 1 / 4, 8); },
};
PioneerDDJGRV6.rollTime = {
  param: "parameter1", // Roll length step 0..7 = 1/16..8 beats
  toValue: function (beats) {
    return PioneerDDJGRV6.clamp(Math.round(Math.log(beats) / Math.LN2) + 4, 0, 7);
  },
};
PioneerDDJGRV6.fxTimeByPosition = {
  0: PioneerDDJGRV6.echoTime,    // Delay
  1: PioneerDDJGRV6.echoTime,    // Echo
  2: PioneerDDJGRV6.echoTime,    // L.C.Echo
  3: PioneerDDJGRV6.phaserTime,  // Spiral (Phaser)
  4: PioneerDDJGRV6.flangerTime, // Helix (Flanger)
  6: PioneerDDJGRV6.flangerTime, // Flanger
  7: PioneerDDJGRV6.phaserTime,  // Phaser
  9: PioneerDDJGRV6.tremoloTime, // Trans (Tremolo)
  11: PioneerDDJGRV6.rollTime,   // Roll
  12: PioneerDDJGRV6.tremoloTime, // Mobius (Tremolo)
  13: PioneerDDJGRV6.tremoloTime, // Mobius (Tremolo)
};

PioneerDDJGRV6.applyBeatFraction = function () {
  var spec = PioneerDDJGRV6.fxTimeByPosition[PioneerDDJGRV6.currentFxPos];
  if (spec) {
    engine.setValue(
      "[EffectRack1_EffectUnit1_Effect1]",
      spec.param,
      spec.toValue(PioneerDDJGRV6.beatValues[PioneerDDJGRV6.beatIndex])
    );
  }
  midi.sendShortMsg(0xb4, 0x64, PioneerDDJGRV6.beatF9vals[PioneerDDJGRV6.beatIndex]);
};

PioneerDDJGRV6.beatLeft = function (channel, control, value, status, group) {
    if (value !== 0x7f) return;
    if (PioneerDDJGRV6.beatIndex > 0) PioneerDDJGRV6.beatIndex--;
    PioneerDDJGRV6.applyBeatFraction();
};

PioneerDDJGRV6.beatRight = function (channel, control, value, status, group) {
    if (value !== 0x7f) return;
    if (PioneerDDJGRV6.beatIndex < PioneerDDJGRV6.beatValues.length - 1) {
        PioneerDDJGRV6.beatIndex++;
    }
    PioneerDDJGRV6.applyBeatFraction();
};

PioneerDDJGRV6.shutdown = function () {
  PioneerDDJGRV6.LightOff();
  PioneerDDJGRV6.decks.forEach(function(deck) {
    deck.shutdown();
  });
};
