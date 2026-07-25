import Gvc from 'gi://Gvc';
import GObject from 'gi://GObject';

import {
    VOLUME_BOOST_MULTIPLIER,
    volumeFractionFromStream,
} from './volume-logic.js';

export {
    VOLUME_EPSILON,
    VOLUME_BOOST_MULTIPLIER,
    volumeFractionFromStream,
    shouldSkipVolumeSet,
    resolveUserVolume,
    shouldSuppressUserVolumeTracking,
    computeTargetVolumeFraction,
} from './volume-logic.js';

export const VolumeController = GObject.registerClass({
    GTypeName: 'FullscreenModeVolumeController',
}, class VolumeController extends GObject.Object {
    _init() {
        super._init();

        this._mixer = null;
        this._ready = false;
        this._defaultAmplifiedMax = 0;
    }

    get ready() {
        return this._ready;
    }

    get mixer() {
        return this._mixer;
    }

    open() {
        if (this._mixer)
            return;

        this._mixer = new Gvc.MixerControl({name: 'Fullscreen Mode'});
        this._mixer.connectObject(
            'state-changed', (_control, state) => {
                this._ready = state === Gvc.MixerControlState.READY;
                if (this._ready)
                    this._defaultAmplifiedMax = this._mixer.get_vol_max_amplified();
            },
            this,
        );
        this._mixer.open();
    }

    close() {
        if (!this._mixer)
            return;

        this._restoreAmplifiedMax();
        this._mixer.disconnectObject(this);
        this._mixer.close();
        this._mixer = null;
        this._ready = false;
        this._defaultAmplifiedMax = 0;
    }

    getDefaultSink() {
        if (!this._ready)
            return null;

        return this._mixer.get_default_sink();
    }

    getCurrentVolumeFraction() {
        return volumeFractionFromStream(this._mixer, this.getDefaultSink());
    }

    setVolumeFraction(fraction, {boost = false} = {}) {
        const sink = this.getDefaultSink();
        if (!sink || !this._mixer)
            return;

        const volMaxNorm = this._mixer.get_vol_max_norm();
        if (volMaxNorm <= 0)
            return;

        if (boost) {
            const amplifiedMax = volMaxNorm * VOLUME_BOOST_MULTIPLIER;
            this._mixer.vol_max_amplified = amplifiedMax;
            const targetVolume = Math.round(amplifiedMax);
            if (Math.abs(sink.volume - targetVolume) < 1)
                return;

            sink.volume = targetVolume;
        } else {
            this._restoreAmplifiedMax();
            const targetVolume = Math.round(Math.min(Math.max(fraction, 0), 1) * volMaxNorm);
            if (Math.abs(sink.volume - targetVolume) < 1)
                return;

            sink.volume = targetVolume;
        }

        sink.change_is_muted(false);
        sink.push_volume();
    }

    _restoreAmplifiedMax() {
        if (!this._mixer || this._defaultAmplifiedMax <= 0)
            return;

        this._mixer.vol_max_amplified = this._defaultAmplifiedMax;
    }
});
