// SPDX-License-Identifier: GPL-3.0-or-later
//
// Battery state aggregation for the Battery Time extension.
//
// Primary source: UPower's DisplayDevice over D-Bus (org.freedesktop.UPower),
// which aggregates all batteries and already smooths its estimates.
// Fallback: /sys/class/power_supply battery attributes, so the indicator still
// works when UPower is unavailable or does not report a time estimate.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

const UPOWER_NAME = 'org.freedesktop.UPower';
const UPOWER_DISPLAY_DEVICE = '/org/freedesktop/UPower/devices/DisplayDevice';
const UPOWER_DEVICE_IFACE = 'org.freedesktop.UPower.Device';
const POWER_SUPPLY_DIR = '/sys/class/power_supply';
const POLL_INTERVAL_SECONDS = 15;

// UPowerDeviceState from upower-glib.
const UPowerState = {
    UNKNOWN: 0,
    CHARGING: 1,
    DISCHARGING: 2,
    EMPTY: 3,
    FULLY_CHARGED: 4,
    PENDING_CHARGE: 5,
};

function emptySnapshot() {
    return {
        present: false,
        state: 'unknown',
        percentage: null,
        timeToEmpty: null,
        timeToFull: null,
        energy: null,           // Wh
        energyFull: null,       // Wh
        energyRate: null,       // W (magnitude)
        capacity: null,         // health, percent of design capacity
        chargeThresholdEnabled: false,
        iconName: null,
        source: null,           // 'upower' | 'sysfs'
    };
}

function numberOrNull(value) {
    if (value === null || value === undefined)
        return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function firstNonNull(a, b) {
    return a !== null && a !== undefined ? a : (b ?? null);
}

function firstPositive(a, b) {
    if (a !== null && a !== undefined && Number.isFinite(a) && a > 0)
        return a;
    if (b !== null && b !== undefined && Number.isFinite(b) && b > 0)
        return b;
    return null;
}

function clampPercent(value) {
    if (value === null || !Number.isFinite(value))
        return null;
    return Math.min(100, Math.max(0, value));
}

function stateFromUPower(value) {
    switch (value) {
    case UPowerState.CHARGING:
        return 'charging';
    case UPowerState.DISCHARGING:
        return 'discharging';
    case UPowerState.EMPTY:
        return 'empty';
    case UPowerState.FULLY_CHARGED:
        return 'fully-charged';
    case UPowerState.PENDING_CHARGE:
        return 'pending-charge';
    default:
        return 'unknown';
    }
}

function statesEqual(a, b) {
    for (const key of Object.keys(a)) {
        if (a[key] !== b[key])
            return false;
    }
    return true;
}

// ---------------------------------------------------------------------------
// sysfs fallback
// ---------------------------------------------------------------------------

function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok)
            return null;
        return new TextDecoder().decode(bytes).trim();
    } catch {
        return null;
    }
}

function readNumber(dir, name) {
    const text = readText(`${dir}/${name}`);
    if (text === null || text === '')
        return null;
    const value = Number(text);
    return Number.isFinite(value) ? value : null;
}

function listDirectory(path) {
    const names = [];
    let dir;
    try {
        dir = GLib.Dir.open(path, 0);
    } catch {
        return names;
    }
    try {
        let name;
        while ((name = dir.read_name()) !== null)
            names.push(name);
    } finally {
        dir.close();
    }
    return names;
}

function sumOrNull(values) {
    const present = values.filter(v => v !== null && v !== undefined && Number.isFinite(v));
    if (present.length === 0)
        return null;
    return present.reduce((total, v) => total + v, 0);
}

function readBattery(dir, name) {
    const type = readText(`${dir}/type`);
    if (type === null) {
        if (!name.startsWith('BAT') && !name.startsWith('CMB'))
            return null;
    } else if (type !== 'Battery') {
        return null;
    }

    if (readText(`${dir}/present`) === '0')
        return null;

    const status = (readText(`${dir}/status`) ?? 'unknown').toLowerCase();
    const capacity = readNumber(dir, 'capacity');

    // Prefer energy-based units (µWh / µW), fall back to charge/current
    // (µAh / µA) combined with voltage (µV).
    let energy = readNumber(dir, 'energy_now');
    let energyFull = readNumber(dir, 'energy_full');
    let energyFullDesign = readNumber(dir, 'energy_full_design');
    let power = readNumber(dir, 'power_now');

    const chargeNow = readNumber(dir, 'charge_now');
    const chargeFull = readNumber(dir, 'charge_full');
    const chargeFullDesign = readNumber(dir, 'charge_full_design');
    const currentNow = readNumber(dir, 'current_now');
    const voltage = readNumber(dir, 'voltage_now') ?? readNumber(dir, 'voltage_min_design');

    if (voltage !== null && voltage > 0) {
        if (energy === null && chargeNow !== null)
            energy = chargeNow * voltage / 1e12;
        if (energyFull === null && chargeFull !== null)
            energyFull = chargeFull * voltage / 1e12;
        if (energyFullDesign === null && chargeFullDesign !== null)
            energyFullDesign = chargeFullDesign * voltage / 1e12;
        if (power === null && currentNow !== null)
            power = Math.abs(currentNow) * voltage / 1e12;
    }

    const threshold = readNumber(dir, 'charge_control_end_threshold');

    return {
        status,
        capacity,
        energy: energy !== null ? energy / 1e6 : null,
        energyFull: energyFull !== null ? energyFull / 1e6 : null,
        energyFullDesign: energyFullDesign !== null ? energyFullDesign / 1e6 : null,
        power: power !== null ? power / 1e6 : null,
        thresholdEnabled: threshold !== null && threshold > 0 && threshold < 100,
    };
}

function readSysfsSnapshot() {
    const snapshot = emptySnapshot();

    const batteries = [];
    for (const name of listDirectory(POWER_SUPPLY_DIR)) {
        const battery = readBattery(`${POWER_SUPPLY_DIR}/${name}`, name);
        if (battery !== null)
            batteries.push(battery);
    }

    snapshot.present = batteries.length > 0;
    if (!snapshot.present)
        return snapshot;

    const statuses = batteries.map(b => b.status);
    if (statuses.includes('discharging'))
        snapshot.state = 'discharging';
    else if (statuses.includes('charging'))
        snapshot.state = 'charging';
    else if (statuses.every(s => s === 'full'))
        snapshot.state = 'fully-charged';
    else if (statuses.includes('not charging'))
        snapshot.state = 'pending-charge';
    else if (statuses.includes('empty'))
        snapshot.state = 'empty';

    snapshot.energy = sumOrNull(batteries.map(b => b.energy));
    snapshot.energyFull = sumOrNull(batteries.map(b => b.energyFull));
    const energyFullDesign = sumOrNull(batteries.map(b => b.energyFullDesign));
    const power = sumOrNull(batteries.map(b => b.power));
    snapshot.energyRate = power !== null && power > 0 ? power : null;
    snapshot.chargeThresholdEnabled = batteries.some(b => b.thresholdEnabled);

    if (snapshot.energy !== null && snapshot.energyFull !== null && snapshot.energyFull > 0) {
        snapshot.percentage = clampPercent(100 * snapshot.energy / snapshot.energyFull);
    } else {
        const capacities = batteries.map(b => b.capacity).filter(v => v !== null && v !== undefined);
        if (capacities.length > 0)
            snapshot.percentage = clampPercent(capacities.reduce((a, b) => a + b, 0) / capacities.length);
    }

    if (snapshot.energyFull !== null && energyFullDesign !== null && energyFullDesign > 0)
        snapshot.capacity = clampPercent(100 * snapshot.energyFull / energyFullDesign);

    if (snapshot.state === 'discharging' && snapshot.energy !== null && snapshot.energyRate !== null && snapshot.energy > 0)
        snapshot.timeToEmpty = Math.round(snapshot.energy / snapshot.energyRate * 3600);

    if (snapshot.state === 'charging' && snapshot.energy !== null && snapshot.energyFull !== null &&
        snapshot.energyRate !== null && snapshot.energyFull > snapshot.energy) {
        snapshot.timeToFull = Math.round(
            (snapshot.energyFull - snapshot.energy) / snapshot.energyRate * 3600);
    }

    return snapshot;
}

// ---------------------------------------------------------------------------
// Monitor
// ---------------------------------------------------------------------------

export const BatteryMonitor = GObject.registerClass({
    GTypeName: 'BatteryTimeMonitor',
    Signals: {
        'changed': {},
    },
}, class BatteryMonitor extends GObject.Object {
    constructor() {
        super();
        this._started = false;
        this._proxy = null;
        this._proxySignalIds = [];
        this._cancellable = null;
        this._pollId = 0;
        this._state = emptySnapshot();
    }

    get state() {
        return this._state;
    }

    start() {
        if (this._started)
            return;
        this._started = true;
        this._cancellable = new Gio.Cancellable();
        this._createProxy();
        this._refresh();
        this._pollId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, POLL_INTERVAL_SECONDS, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    stop() {
        if (!this._started)
            return;
        this._started = false;

        if (this._pollId) {
            GLib.source_remove(this._pollId);
            this._pollId = 0;
        }

        if (this._proxy) {
            for (const id of this._proxySignalIds)
                this._proxy.disconnect(id);
            this._proxy = null;
        }
        this._proxySignalIds = [];

        this._cancellable?.cancel();
        this._cancellable = null;
    }

    _createProxy() {
        Gio.DBusProxy.new_for_bus(
            Gio.BusType.SYSTEM,
            Gio.DBusProxyFlags.NONE,
            null,
            UPOWER_NAME,
            UPOWER_DISPLAY_DEVICE,
            UPOWER_DEVICE_IFACE,
            this._cancellable,
            (source, result) => {
                if (!this._started || !this._cancellable)
                    return;

                let proxy;
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(result);
                } catch (e) {
                    console.debug(`Battery Time: UPower unavailable, using sysfs only: ${e.message}`);
                    return;
                }

                this._proxy = proxy;
                this._proxySignalIds = [
                    proxy.connect('g-properties-changed', () => this._refresh()),
                    proxy.connect('g-signal', (p, senderName, signalName) => {
                        if (signalName === 'Device.Changed')
                            this._refresh();
                    }),
                ];
                this._refresh();
            });
    }

    _readUPower() {
        if (!this._proxy)
            return null;

        const prop = name => {
            const variant = this._proxy.get_cached_property(name);
            if (variant === null)
                return null;
            try {
                return variant.deepUnpack();
            } catch {
                return null;
            }
        };

        const rawState = numberOrNull(prop('State'));
        const percentage = numberOrNull(prop('Percentage'));
        if (rawState === null && percentage === null)
            return null;

        const snapshot = emptySnapshot();
        snapshot.present = prop('IsPresent') === true;
        snapshot.state = stateFromUPower(rawState);
        snapshot.percentage = clampPercent(percentage);
        snapshot.energy = numberOrNull(prop('Energy'));
        snapshot.energyFull = numberOrNull(prop('EnergyFull'));

        const energyFullDesign = numberOrNull(prop('EnergyFullDesign'));
        const energyRate = numberOrNull(prop('EnergyRate'));
        snapshot.energyRate = energyRate !== null && Math.abs(energyRate) > 0
            ? Math.abs(energyRate) : null;

        const timeToEmpty = numberOrNull(prop('TimeToEmpty'));
        const timeToFull = numberOrNull(prop('TimeToFull'));
        snapshot.timeToEmpty = timeToEmpty !== null && timeToEmpty > 0 ? timeToEmpty : null;
        snapshot.timeToFull = timeToFull !== null && timeToFull > 0 ? timeToFull : null;

        const upowerCapacity = numberOrNull(prop('Capacity'));
        if (upowerCapacity !== null && upowerCapacity > 0)
            snapshot.capacity = clampPercent(upowerCapacity);
        else if (snapshot.energyFull !== null && energyFullDesign !== null && energyFullDesign > 0)
            snapshot.capacity = clampPercent(100 * snapshot.energyFull / energyFullDesign);

        snapshot.chargeThresholdEnabled = prop('ChargeThresholdEnabled') === true;
        const iconName = prop('IconName');
        snapshot.iconName = typeof iconName === 'string' ? iconName : null;

        return snapshot;
    }

    _merge(upower, sysfs) {
        const merged = emptySnapshot();
        const u = upower?.present ? upower : null;
        merged.present = Boolean(u || sysfs.present);
        if (!merged.present)
            return merged;

        merged.state = u && u.state !== 'unknown' ? u.state : sysfs.state;
        merged.percentage = firstNonNull(u?.percentage, sysfs.percentage);
        merged.energy = firstNonNull(u?.energy, sysfs.energy);
        merged.energyFull = firstNonNull(u?.energyFull, sysfs.energyFull);
        merged.energyRate = firstPositive(u?.energyRate, sysfs.energyRate);
        merged.capacity = firstPositive(u?.capacity, sysfs.capacity);
        merged.chargeThresholdEnabled = Boolean(u?.chargeThresholdEnabled || sysfs.chargeThresholdEnabled);
        merged.iconName = u?.iconName ?? sysfs.iconName;
        merged.source = u ? 'upower' : 'sysfs';

        if (merged.state === 'discharging') {
            let estimate = firstPositive(u?.timeToEmpty, null);
            if (estimate === null && merged.energy !== null && merged.energyRate !== null && merged.energy > 0)
                estimate = Math.round(merged.energy / merged.energyRate * 3600);
            merged.timeToEmpty = firstPositive(estimate, sysfs.timeToEmpty);
        } else if (merged.state === 'charging') {
            let estimate = firstPositive(u?.timeToFull, null);
            if (estimate === null && merged.energy !== null && merged.energyFull !== null &&
                merged.energyRate !== null && merged.energyFull > merged.energy) {
                estimate = Math.round(
                    (merged.energyFull - merged.energy) / merged.energyRate * 3600);
            }
            merged.timeToFull = firstPositive(estimate, sysfs.timeToFull);
        }

        return merged;
    }

    _refresh() {
        if (!this._started)
            return;

        const next = this._merge(this._readUPower(), readSysfsSnapshot());
        if (statesEqual(this._state, next))
            return;

        this._state = next;
        this.emit('changed');
    }
});
