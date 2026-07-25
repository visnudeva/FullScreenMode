export const VOLUME_EPSILON = 0.01;
export const VOLUME_BOOST_MULTIPLIER = 1.5;

export function volumeFractionFromStream(mixer, stream) {
    if (!mixer || !stream)
        return -1;

    const max = mixer.get_vol_max_norm();
    if (max <= 0)
        return -1;

    return stream.volume / max;
}

export function shouldSkipVolumeSet(currentFraction, targetFraction) {
    return Math.abs(currentFraction - targetFraction) < VOLUME_EPSILON;
}

export function resolveUserVolume({lastKnownVolume, savedVolume, currentVolume}) {
    if (lastKnownVolume >= 0)
        return lastKnownVolume;

    if (savedVolume >= 0)
        return savedVolume;

    return currentVolume;
}

export function shouldSuppressUserVolumeTracking({
    isVideoActive,
    settingVolume,
}) {
    return isVideoActive || settingVolume;
}

export function computeTargetVolumeFraction(targetVolume) {
    return Math.min(Math.max(targetVolume, 0), 1);
}
