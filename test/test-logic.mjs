import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
    BRIGHTNESS_EPSILON,
    VIDEO_BRIGHTNESS,
    resolveUserBrightness,
    shouldSkipBrightnessSet,
    shouldSuppressUserBrightnessTracking,
} from '../lib/brightness.js';
import {
    MEDIA_WINDOW_CLASSES,
    VIDEO_TITLE_KEYWORDS,
    shouldActivateVideoMode,
} from '../lib/video-detection.js';
import {
    VOLUME_BOOST_MULTIPLIER,
    VOLUME_EPSILON,
    computeTargetVolumeFraction,
    resolveUserVolume,
    shouldSkipVolumeSet,
    shouldSuppressUserVolumeTracking,
    volumeFractionFromStream,
} from '../lib/volume-logic.js';

describe('video detection', () => {
    it('activates for fullscreen media player windows', () => {
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'vlc',
            windowTitle: 'Movie.mkv',
        }), true);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'firefox',
            windowTitle: 'Example Site',
        }), true);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'mpv',
            windowTitle: '',
        }), true);
    });

    it('activates for fullscreen windows with media titles', () => {
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'SomeApp',
            windowTitle: 'YouTube - Cool Video',
        }), true);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'Electron',
            windowTitle: 'Netflix',
        }), true);
    });

    it('does not activate when not fullscreen', () => {
        assert.equal(shouldActivateVideoMode({
            isFullscreen: false,
            windowClass: 'vlc',
            windowTitle: 'Movie.mkv',
        }), false);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: false,
            windowClass: 'firefox',
            windowTitle: 'YouTube',
        }), false);
    });

    it('does not activate for unrelated fullscreen windows', () => {
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'org.gnome.Nautilus',
            windowTitle: 'Home',
        }), false);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'gedit',
            windowTitle: 'notes.txt',
        }), false);
    });

    it('is case-insensitive for class and title matching', () => {
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'VLC',
            windowTitle: '',
        }), true);
        assert.equal(shouldActivateVideoMode({
            isFullscreen: true,
            windowClass: 'Custom',
            windowTitle: 'NETFLIX Original',
        }), true);
    });

    it('exports expected media class and keyword lists', () => {
        assert.ok(MEDIA_WINDOW_CLASSES.includes('vlc'));
        assert.ok(MEDIA_WINDOW_CLASSES.includes('firefox'));
        assert.ok(VIDEO_TITLE_KEYWORDS.includes('youtube'));
        assert.ok(VIDEO_TITLE_KEYWORDS.includes('netflix'));
    });
});

describe('brightness helpers', () => {
    it('uses maximum brightness for video mode', () => {
        assert.equal(VIDEO_BRIGHTNESS, 1.0);
    });

    it('skips brightness sets within epsilon', () => {
        assert.equal(shouldSkipBrightnessSet(0.5, 0.5), true);
        assert.equal(shouldSkipBrightnessSet(0.5, 0.5 + BRIGHTNESS_EPSILON / 2), true);
        assert.equal(shouldSkipBrightnessSet(0.5, 0.7), false);
    });

    it('resolves user brightness with priority lastKnown > saved > current', () => {
        assert.equal(resolveUserBrightness({
            lastKnownBrightness: 0.4,
            savedBrightness: 0.2,
            currentBrightness: 0.1,
        }), 0.4);
        assert.equal(resolveUserBrightness({
            lastKnownBrightness: -1,
            savedBrightness: 0.2,
            currentBrightness: 0.1,
        }), 0.2);
        assert.equal(resolveUserBrightness({
            lastKnownBrightness: -1,
            savedBrightness: -1,
            currentBrightness: 0.1,
        }), 0.1);
    });

    it('suppresses tracking while active, setting, or in resume guard', () => {
        assert.equal(shouldSuppressUserBrightnessTracking({
            isVideoActive: true,
            settingBrightness: false,
            monotonicNow: 1000,
            postResumeGuardUntil: 0,
        }), true);
        assert.equal(shouldSuppressUserBrightnessTracking({
            isVideoActive: false,
            settingBrightness: true,
            monotonicNow: 1000,
            postResumeGuardUntil: 0,
        }), true);
        assert.equal(shouldSuppressUserBrightnessTracking({
            isVideoActive: false,
            settingBrightness: false,
            monotonicNow: 1000,
            postResumeGuardUntil: 2000,
        }), true);
        assert.equal(shouldSuppressUserBrightnessTracking({
            isVideoActive: false,
            settingBrightness: false,
            monotonicNow: 3000,
            postResumeGuardUntil: 2000,
        }), false);
    });
});

describe('volume helpers', () => {
    it('computes and clamps target volume fraction', () => {
        assert.equal(computeTargetVolumeFraction(0.75), 0.75);
        assert.equal(computeTargetVolumeFraction(-0.2), 0);
        assert.equal(computeTargetVolumeFraction(1.5), 1);
    });

    it('skips volume sets within epsilon', () => {
        assert.equal(shouldSkipVolumeSet(0.5, 0.5), true);
        assert.equal(shouldSkipVolumeSet(0.5, 0.5 + VOLUME_EPSILON / 2), true);
        assert.equal(shouldSkipVolumeSet(0.5, 0.8), false);
    });

    it('resolves user volume with priority lastKnown > saved > current', () => {
        assert.equal(resolveUserVolume({
            lastKnownVolume: 0.6,
            savedVolume: 0.3,
            currentVolume: 0.1,
        }), 0.6);
        assert.equal(resolveUserVolume({
            lastKnownVolume: -1,
            savedVolume: 0.3,
            currentVolume: 0.1,
        }), 0.3);
        assert.equal(resolveUserVolume({
            lastKnownVolume: -1,
            savedVolume: -1,
            currentVolume: 0.1,
        }), 0.1);
    });

    it('suppresses tracking while video is active or volume is being set', () => {
        assert.equal(shouldSuppressUserVolumeTracking({
            isVideoActive: true,
            settingVolume: false,
        }), true);
        assert.equal(shouldSuppressUserVolumeTracking({
            isVideoActive: false,
            settingVolume: true,
        }), true);
        assert.equal(shouldSuppressUserVolumeTracking({
            isVideoActive: false,
            settingVolume: false,
        }), false);
    });

    it('computes volume fraction from mixer stream', () => {
        const mixer = {get_vol_max_norm: () => 65536};
        assert.equal(volumeFractionFromStream(mixer, {volume: 32768}), 0.5);
        assert.equal(volumeFractionFromStream(null, {volume: 32768}), -1);
        assert.equal(volumeFractionFromStream(mixer, null), -1);
        assert.equal(volumeFractionFromStream({get_vol_max_norm: () => 0}, {volume: 10}), -1);
    });

    it('exposes the 150% boost multiplier', () => {
        assert.equal(VOLUME_BOOST_MULTIPLIER, 1.5);
    });
});

describe('metadata and schema contract', () => {
    it('uses donations.kofi and has no preferences key', async () => {
        const {readFile} = await import('node:fs/promises');
        const metadata = JSON.parse(
            await readFile(new URL('../metadata.json', import.meta.url), 'utf8'),
        );

        assert.equal(metadata.donations?.kofi, 'visnu_deva');
        assert.equal('preferences' in metadata, false);
        assert.equal(metadata['settings-schema'], 'org.gnome.shell.extensions.fullscreen-mode');
    });

    it('declares the settings keys used by the extension', async () => {
        const {readFile} = await import('node:fs/promises');
        const schema = await readFile(
            new URL('../schemas/org.gnome.shell.extensions.fullscreen-mode.gschema.xml', import.meta.url),
            'utf8',
        );

        for (const key of [
            'extension-enabled',
            'saved-brightness',
            'saved-volume',
            'enable-brightness',
            'enable-volume',
            'fullscreen-volume',
            'enable-bluetooth',
            'bluetooth-off-delay',
            'enable-volume-boost',
        ])
            assert.match(schema, new RegExp(`name="${key}"`));
    });
});
