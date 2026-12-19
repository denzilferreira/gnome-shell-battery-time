// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pure formatting helpers for the Battery Time extension.

/**
 * Formats a duration given in seconds as "45m", "2h", or "2h 5m".
 *
 * @param {number|null} seconds duration in seconds
 * @returns {string|null} formatted duration, or null if unknown/invalid
 */
export function formatDuration(seconds) {
    if (seconds === null || seconds === undefined ||
        !Number.isFinite(seconds) || seconds <= 0)
        return null;

    const totalMinutes = Math.max(1, Math.round(seconds / 60));
    if (totalMinutes < 60)
        return `${totalMinutes}m`;

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/**
 * @param {number|null} percentage
 * @returns {string|null}
 */
export function formatPercent(percentage) {
    if (percentage === null || percentage === undefined ||
        !Number.isFinite(percentage))
        return null;
    return `${Math.round(percentage)}%`;
}

/**
 * @param {number|null} watts power in watts
 * @returns {string|null}
 */
export function formatPower(watts) {
    if (watts === null || watts === undefined ||
        !Number.isFinite(watts) || watts <= 0)
        return null;
    const digits = watts >= 10 ? 1 : 2;
    return `${watts.toFixed(digits)} W`;
}

/**
 * @param {number|null} wh energy in watt-hours
 * @returns {string|null}
 */
export function formatEnergy(wh) {
    if (wh === null || wh === undefined ||
        !Number.isFinite(wh) || wh < 0)
        return null;
    return `${wh.toFixed(1)} Wh`;
}

/**
 * Mirrors GNOME Shell's own battery icon selection so the indicator matches
 * the system status icon.
 *
 * @param {object} state battery snapshot
 * @returns {string} symbolic icon name
 */
export function iconNameForState(state) {
    if (!state?.present)
        return 'battery-missing-symbolic';

    const fillLevel = Math.min(100, 10 * Math.floor((state.percentage ?? 0) / 10));
    const charged = state.state === 'fully-charged' ||
        (state.state === 'charging' && fillLevel === 100);
    if (charged)
        return 'battery-level-100-charged-symbolic';

    let chargingSuffix = '';
    if (state.state === 'charging')
        chargingSuffix = '-charging';
    else if (state.state === 'pending-charge' && state.chargeThresholdEnabled)
        chargingSuffix = '-plugged-in';

    return `battery-level-${fillLevel}${chargingSuffix}-symbolic`;
}
