import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gvc from 'gi://Gvc';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BluetoothController} from './lib/bluetooth.js';
import {FullscreenModeIndicator} from './lib/indicator.js';
import {
    resolveUserBrightness,
    shouldSkipBrightnessSet,
    shouldSuppressUserBrightnessTracking,
    VIDEO_BRIGHTNESS,
} from './lib/brightness.js';
import {
    computeTargetVolumeFraction,
    resolveUserVolume,
    shouldSkipVolumeSet,
    shouldSuppressUserVolumeTracking,
    VOLUME_BOOST_MULTIPLIER,
    VolumeController,
} from './lib/volume.js';
import {shouldActivateVideoMode} from './lib/video-detection.js';

const SETTLE_DELAY_MS = 1000;
const POST_RESUME_GUARD_MS = 5000;
const RESUME_RESTORE_DELAYS_MS = [0, 1000, 2500, 4500];
const MONITOR_INTERVAL_SEC = 1;

export default class FullscreenModeExtension extends Extension {
    _brightnessProxy = null;
    _settings = null;
    _volumeController = null;
    _bluetoothController = null;
    _isVideoActive = false;
    _lastKnownBrightness = -1;
    _lastKnownVolume = -1;
    _bluetoothAirplaneBeforeVideo = null;
    _bluetoothOffTimeoutId = null;
    _timeoutId = null;
    _monitorTimeoutId = null;
    _sleepSignalId = null;
    _brightnessBeforeSleep = -1;
    _resumeRestoreTimeouts = [];
    _postResumeGuardUntil = 0;
    _settingBrightness = false;
    _settingBrightnessIdleId = null;
    _settingVolume = false;
    _settingVolumeIdleId = null;
    _volumeSink = null;
    _indicator = null;

    enable() {
        this._settings = this.getSettings();
        this._indicator = new FullscreenModeIndicator(this);

        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_DELAY_MS, () => {
            this._initialize();
            this._timeoutId = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;

        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }

        this._clearResumeRestoreTimeouts();
        this._clearBluetoothOffTimeout();
        this._stopMonitoring();
        this._disconnectBrightnessMonitor();
        this._disconnectVolumeMonitor();
        this._disconnectVolumeMixer();
        this._disconnectSleepMonitor();
        this._exitVideoMode(true);

        this._settings?.disconnectObject(this);
        this._volumeController?.close();
        this._volumeController = null;
        this._bluetoothController?.close();
        this._bluetoothController = null;

        this._brightnessProxy = null;
        this._settings = null;
        this._isVideoActive = false;
        this._lastKnownBrightness = -1;
        this._lastKnownVolume = -1;
        this._bluetoothAirplaneBeforeVideo = null;
        this._postResumeGuardUntil = 0;

        if (this._settingBrightnessIdleId) {
            GLib.source_remove(this._settingBrightnessIdleId);
            this._settingBrightnessIdleId = null;
        }
        this._settingBrightness = false;

        if (this._settingVolumeIdleId) {
            GLib.source_remove(this._settingVolumeIdleId);
            this._settingVolumeIdleId = null;
        }
        this._settingVolume = false;
    }

    _clearResumeRestoreTimeouts() {
        for (const id of this._resumeRestoreTimeouts) {
            GLib.source_remove(id);
        }
        this._resumeRestoreTimeouts = [];
    }

    _initialize() {
        const brightnessManager = Main.brightnessManager;
        if (brightnessManager?.globalScale) {
            this._brightnessProxy = brightnessManager.globalScale;

            const savedBrightness = this._settings.get_double('saved-brightness');
            if (savedBrightness >= 0) {
                this._lastKnownBrightness = savedBrightness;
                this._scheduleBrightnessRestore(savedBrightness);
            } else {
                const currentBrightness = this._getBrightness();
                if (currentBrightness >= 0)
                    this._lastKnownBrightness = currentBrightness;
            }

            this._connectBrightnessMonitor();
        }

        this._volumeController = new VolumeController();
        this._volumeController.open();

        const savedVolume = this._settings.get_double('saved-volume');
        if (savedVolume >= 0) {
            this._lastKnownVolume = savedVolume;
        } else {
            const currentVolume = this._getVolumeFraction();
            if (currentVolume >= 0)
                this._lastKnownVolume = currentVolume;
        }

        this._bluetoothController = new BluetoothController();
        this._bluetoothController.open();

        this._settings.connectObject(
            'changed::extension-enabled',
            () => {
                if (!this._settings.get_boolean('extension-enabled'))
                    this._exitVideoMode(true);
            },
            'changed::enable-volume-boost',
            () => {
                if (this._isVideoActive && this._settings.get_boolean('enable-volume'))
                    this._applyVolumeBoostState();
            },
            'changed::fullscreen-volume',
            () => {
                if (this._isVideoActive
                    && this._settings.get_boolean('enable-volume')
                    && !this._settings.get_boolean('enable-volume-boost'))
                    this._applyTargetVolume();
            },
            'changed::enable-brightness',
            () => {
                if (!this._isVideoActive)
                    return;

                if (this._settings.get_boolean('enable-brightness'))
                    this._setBrightness(VIDEO_BRIGHTNESS);
                else
                    this._restoreBrightness();
            },
            'changed::enable-volume',
            () => {
                if (!this._isVideoActive)
                    return;

                if (this._settings.get_boolean('enable-volume')) {
                    const currentVolume = this._getVolumeFraction();
                    if (currentVolume >= 0) {
                        this._lastKnownVolume = currentVolume;
                        this._persistVolume(currentVolume);
                    }
                    this._applyVolumeBoostState();
                } else {
                    this._restoreVolume();
                }
            },
            'changed::enable-bluetooth',
            () => {
                if (!this._isVideoActive)
                    return;

                if (this._settings.get_boolean('enable-bluetooth'))
                    this._enableBluetoothForVideo();
                else
                    this._restoreBluetoothImmediate();
            },
            this,
        );

        this._startMonitoring();
        this._checkFullscreenVideo();
        this._connectSleepMonitor();
        this._connectVolumeMonitorWhenReady();
    }

    _connectVolumeMonitorWhenReady() {
        if (!this._volumeController?.mixer)
            return;

        this._volumeController.mixer.connectObject(
            'state-changed', (_control, state) => {
                if (state !== Gvc.MixerControlState.READY)
                    return;
                this._disconnectVolumeMonitor();
                this._connectVolumeMonitor();
                if (this._isVideoActive && this._settings.get_boolean('enable-volume'))
                    this._applyTargetVolume();
            },
            'default-sink-changed', () => {
                this._disconnectVolumeMonitor();
                this._connectVolumeMonitor();
            },
            this,
        );

        if (this._volumeController.ready)
            this._connectVolumeMonitor();
    }

    _connectVolumeMonitor() {
        if (this._volumeSink !== null)
            return;

        const sink = this._volumeController?.getDefaultSink();
        if (!sink)
            return;

        sink.connectObject(
            'notify::volume',
            () => this._onVolumeChanged(),
            this,
        );
        this._volumeSink = sink;
    }

    _disconnectVolumeMonitor() {
        if (this._volumeSink) {
            this._volumeSink.disconnectObject(this);
            this._volumeSink = null;
        }
    }

    _disconnectVolumeMixer() {
        this._volumeController?.mixer?.disconnectObject(this);
    }

    _suppressUserBrightnessTracking() {
        return shouldSuppressUserBrightnessTracking({
            isVideoActive: this._isVideoActive,
            settingBrightness: this._settingBrightness,
            monotonicNow: GLib.get_monotonic_time(),
            postResumeGuardUntil: this._postResumeGuardUntil,
        });
    }

    _suppressUserVolumeTracking() {
        return shouldSuppressUserVolumeTracking({
            isVideoActive: this._isVideoActive,
            settingVolume: this._settingVolume,
        });
    }

    _connectSleepMonitor() {
        this._sleepSignalId = Gio.DBus.system.signal_subscribe(
            'org.freedesktop.login1',
            'org.freedesktop.login1.Manager',
            'PrepareForSleep',
            '/org/freedesktop/login1',
            null,
            Gio.DBusSignalFlags.NONE,
            (_connection, _sender, _path, _iface, _signal, params) => {
                const [sleeping] = params.deepUnpack();
                if (sleeping) {
                    this._onPrepareForSleep();
                } else {
                    this._onResumeFromSleep();
                }
            }
        );
    }

    _disconnectSleepMonitor() {
        if (this._sleepSignalId !== null) {
            Gio.DBus.system.signal_unsubscribe(this._sleepSignalId);
            this._sleepSignalId = null;
        }
    }

    _resolveUserBrightness() {
        return resolveUserBrightness({
            lastKnownBrightness: this._lastKnownBrightness,
            savedBrightness: this._settings?.get_double('saved-brightness') ?? -1,
            currentBrightness: this._getBrightness(),
        });
    }

    _resolveUserVolume() {
        return resolveUserVolume({
            lastKnownVolume: this._lastKnownVolume,
            savedVolume: this._settings?.get_double('saved-volume') ?? -1,
            currentVolume: this._getVolumeFraction(),
        });
    }

    _onPrepareForSleep() {
        const brightnessSnapshot = this._resolveUserBrightness();
        this._brightnessBeforeSleep = brightnessSnapshot;
        if (brightnessSnapshot >= 0)
            this._persistBrightness(brightnessSnapshot);

        const volumeSnapshot = this._resolveUserVolume();
        if (volumeSnapshot >= 0)
            this._persistVolume(volumeSnapshot);
    }

    _onResumeFromSleep() {
        let brightnessSnapshot = this._brightnessBeforeSleep;
        this._brightnessBeforeSleep = -1;

        if (brightnessSnapshot < 0)
            brightnessSnapshot = this._resolveUserBrightness();

        if (brightnessSnapshot >= 0 && !this._isVideoActive) {
            this._lastKnownBrightness = brightnessSnapshot;
            this._persistBrightness(brightnessSnapshot);
            this._scheduleBrightnessRestore(brightnessSnapshot);
        }
    }

    _scheduleBrightnessRestore(targetBrightness) {
        this._clearResumeRestoreTimeouts();

        if (targetBrightness < 0)
            return;

        this._postResumeGuardUntil = GLib.get_monotonic_time()
            + POST_RESUME_GUARD_MS * 1000;

        for (const delayMs of RESUME_RESTORE_DELAYS_MS) {
            const timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, () => {
                const index = this._resumeRestoreTimeouts.indexOf(timeoutId);
                if (index >= 0)
                    this._resumeRestoreTimeouts.splice(index, 1);

                if (!this._isVideoActive) {
                    this._lastKnownBrightness = targetBrightness;
                    this._setBrightness(targetBrightness);
                }

                return GLib.SOURCE_REMOVE;
            });
            this._resumeRestoreTimeouts.push(timeoutId);
        }
    }

    _persistBrightness(value) {
        if (value < 0 || !this._settings)
            return;

        this._settings.set_double('saved-brightness', value);
    }

    _persistVolume(value) {
        if (value < 0 || !this._settings)
            return;

        this._settings.set_double('saved-volume', value);
    }

    _connectBrightnessMonitor() {
        this._brightnessProxy?.connectObject(
            'notify::value',
            () => this._onBrightnessChanged(),
            this,
        );
    }

    _disconnectBrightnessMonitor() {
        if (this._brightnessProxy)
            this._brightnessProxy.disconnectObject(this);
    }

    _onBrightnessChanged() {
        if (this._suppressUserBrightnessTracking())
            return;

        const currentBrightness = this._getBrightness();
        if (currentBrightness >= 0) {
            this._lastKnownBrightness = currentBrightness;
            this._persistBrightness(currentBrightness);
        }
    }

    _onVolumeChanged() {
        if (this._suppressUserVolumeTracking())
            return;

        const currentVolume = this._getVolumeFraction();
        if (currentVolume >= 0) {
            this._lastKnownVolume = currentVolume;
            this._persistVolume(currentVolume);
        }
    }

    _startMonitoring() {
        global.display.connectObject(
            'notify::focus-window',
            () => this._checkFullscreenVideo(),
            this,
        );
        global.workspace_manager.connectObject(
            'active-workspace-changed',
            () => this._checkFullscreenVideo(),
            this,
        );

        if (this._monitorTimeoutId) {
            GLib.source_remove(this._monitorTimeoutId);
            this._monitorTimeoutId = null;
        }
        this._monitorTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, MONITOR_INTERVAL_SEC, () => {
            this._checkFullscreenVideo();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopMonitoring() {
        global.display.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);

        if (this._monitorTimeoutId) {
            GLib.source_remove(this._monitorTimeoutId);
            this._monitorTimeoutId = null;
        }
    }

    _checkFullscreenVideo() {
        if (!this._settings?.get_boolean('extension-enabled')) {
            if (this._isVideoActive)
                this._exitVideoMode(true);
            return;
        }

        const focusWindow = global.display.focus_window;
        if (!focusWindow) {
            this._exitVideoMode();
            return;
        }

        const shouldActivate = shouldActivateVideoMode({
            isFullscreen: focusWindow.is_fullscreen(),
            windowClass: focusWindow.get_wm_class() ?? '',
            windowTitle: focusWindow.get_title() ?? '',
        });

        if (shouldActivate && !this._isVideoActive) {
            this._enterVideoMode();
        } else if (!shouldActivate && this._isVideoActive) {
            this._exitVideoMode();
        }
    }

    _enterVideoMode() {
        this._clearResumeRestoreTimeouts();
        this._clearBluetoothOffTimeout();
        this._isVideoActive = true;

        if (this._settings.get_boolean('enable-brightness') && this._brightnessProxy) {
            const currentBrightness = this._getBrightness();
            if (currentBrightness >= 0) {
                this._lastKnownBrightness = currentBrightness;
                this._persistBrightness(currentBrightness);
            }
            this._setBrightness(VIDEO_BRIGHTNESS);
        }

        if (this._settings.get_boolean('enable-volume') && this._volumeController?.ready) {
            const currentVolume = this._getVolumeFraction();
            if (currentVolume >= 0) {
                this._lastKnownVolume = currentVolume;
                this._persistVolume(currentVolume);
            }
            this._applyTargetVolume();
        }

        if (this._settings.get_boolean('enable-bluetooth'))
            this._enableBluetoothForVideo();
    }

    _exitVideoMode(force = false) {
        if (!this._isVideoActive && !force)
            return;

        this._isVideoActive = false;

        if (this._settings?.get_boolean('enable-brightness') || force)
            this._restoreBrightness();

        if (this._settings?.get_boolean('enable-volume') || force)
            this._restoreVolume();

        if (this._settings?.get_boolean('enable-bluetooth') || force)
            this._scheduleBluetoothRestore(force);
    }

    _clearBluetoothOffTimeout() {
        if (this._bluetoothOffTimeoutId) {
            GLib.source_remove(this._bluetoothOffTimeoutId);
            this._bluetoothOffTimeoutId = null;
        }
    }

    _scheduleBluetoothRestore(force = false) {
        this._clearBluetoothOffTimeout();

        if (force) {
            this._restoreBluetooth();
            return;
        }

        const delaySec = this._settings?.get_int('bluetooth-off-delay') ?? 0;

        // -1 = keep Bluetooth on (never auto-off after leaving fullscreen)
        if (delaySec < 0)
            return;

        if (delaySec <= 0) {
            this._restoreBluetooth();
            return;
        }

        this._bluetoothOffTimeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            delaySec,
            () => {
                this._bluetoothOffTimeoutId = null;
                this._restoreBluetooth();
                return GLib.SOURCE_REMOVE;
            },
        );
    }

    _restoreBluetoothImmediate() {
        this._clearBluetoothOffTimeout();
        this._restoreBluetooth();
    }

    _restoreBrightness() {
        if (this._lastKnownBrightness >= 0)
            this._setBrightness(this._lastKnownBrightness);
    }

    _restoreVolume() {
        if (this._lastKnownVolume >= 0)
            this._setVolume(this._lastKnownVolume, {boost: false});
    }

    _enableBluetoothForVideo() {
        if (!this._bluetoothController?.open())
            return;

        // Keep the pre-video airplane state across delayed-off windows so a
        // brief re-entry does not treat the temporary Bluetooth-on state as original.
        if (this._bluetoothAirplaneBeforeVideo === null) {
            const airplaneMode = this._bluetoothController.isAirplaneMode();
            if (airplaneMode !== null)
                this._bluetoothAirplaneBeforeVideo = airplaneMode;
        }

        this._bluetoothController.enable();
    }

    _restoreBluetooth() {
        if (!this._bluetoothController?.open())
            return;

        if (this._bluetoothAirplaneBeforeVideo === null) {
            this._bluetoothController.disable();
            return;
        }

        if (this._bluetoothAirplaneBeforeVideo)
            this._bluetoothController.disable();
        else
            this._bluetoothController.enable();

        this._bluetoothAirplaneBeforeVideo = null;
    }

    _applyTargetVolume() {
        const targetVolume = this._settings.get_double('fullscreen-volume');
        const fraction = computeTargetVolumeFraction(targetVolume);
        this._setVolume(fraction, {boost: false});
    }

    _applyVolumeBoostState() {
        if (this._settings.get_boolean('enable-volume-boost'))
            this._setVolume(VOLUME_BOOST_MULTIPLIER, {boost: true});
        else
            this._applyTargetVolume();
    }

    _getBrightness() {
        return this._brightnessProxy?.value ?? -1;
    }

    _getVolumeFraction() {
        return this._volumeController?.getCurrentVolumeFraction() ?? -1;
    }

    _setBrightness(targetFloat) {
        if (!this._brightnessProxy)
            return;

        const currentBrightness = this._getBrightness();
        if (shouldSkipBrightnessSet(currentBrightness, targetFloat))
            return;

        this._settingBrightness = true;
        this._brightnessProxy.value = targetFloat;
        if (this._settingBrightnessIdleId)
            GLib.source_remove(this._settingBrightnessIdleId);

        this._settingBrightnessIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._settingBrightness = false;
            this._settingBrightnessIdleId = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    _setVolume(targetFraction, {boost = false} = {}) {
        if (!this._volumeController?.ready)
            return;

        const currentVolume = this._getVolumeFraction();
        if (!boost && shouldSkipVolumeSet(currentVolume, Math.min(targetFraction, 1)))
            return;

        this._settingVolume = true;
        this._volumeController.setVolumeFraction(targetFraction, {boost});
        if (this._settingVolumeIdleId)
            GLib.source_remove(this._settingVolumeIdleId);

        this._settingVolumeIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._settingVolume = false;
            this._settingVolumeIdleId = null;
            return GLib.SOURCE_REMOVE;
        });
    }
}
