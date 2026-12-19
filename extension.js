// SPDX-License-Identifier: GPL-3.0-or-later
//
// Battery Time — shows the estimated remaining battery time in the top bar.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {BatteryMonitor} from './batteryMonitor.js';
import * as Format from './format.js';

const BatteryIndicator = GObject.registerClass({
    GTypeName: 'BatteryTimeIndicator',
}, class BatteryIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.0, _('Battery Time'));

        this._extension = extension;
        this._settings = extension.getSettings();
        this._destroyed = false;

        this._buildPanelContent();
        this._buildMenu();

        this._monitor = new BatteryMonitor();
        this._monitor.connectObject('changed', this._sync.bind(this), this);
        this._settings.connectObject(
            'changed::show-icon', this._sync.bind(this),
            'changed::show-percentage', this._sync.bind(this),
            'changed::show-time-to-full', this._sync.bind(this),
            this);

        this._sync();
        this._monitor.start();
    }

    _buildPanelContent() {
        this._box = new St.BoxLayout({
            style_class: 'battery-time-box',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._icon = new St.Icon({
            style_class: 'system-status-icon battery-time-icon',
            icon_name: 'battery-good-symbolic',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._label = new St.Label({
            style_class: 'battery-time-label',
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._percentLabel = new St.Label({
            style_class: 'battery-time-percent',
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._box.add_child(this._icon);
        this._box.add_child(this._label);
        this._box.add_child(this._percentLabel);
        this.add_child(this._box);
    }

    _buildMenu() {
        this._rows = {
            status: this._addInfoRow(),
            charge: this._addInfoRow(),
            time: this._addInfoRow(),
            power: this._addInfoRow(),
            energy: this._addInfoRow(),
            health: this._addInfoRow(),
        };

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const prefsItem = new PopupMenu.PopupMenuItem(_('Preferences…'));
        prefsItem.connect('activate', () => this._extension.openPreferences());
        this.menu.addMenuItem(prefsItem);
    }

    _addInfoRow() {
        const item = new PopupMenu.PopupMenuItem('', {
            reactive: false,
            hover: false,
            can_focus: false,
        });
        item.add_style_class_name('battery-time-info-item');
        item.label.add_style_class_name('battery-time-info-title');
        item.label.x_expand = true;
        item.label.x_align = Clutter.ActorAlign.START;

        const value = new St.Label({
            text: '',
            style_class: 'battery-time-info-value',
            y_align: Clutter.ActorAlign.CENTER,
        });
        item.add_child(value);

        this.menu.addMenuItem(item);
        item.visible = false;
        return {item, title: item.label, value};
    }

    _setRow(row, title, value) {
        const visible = value !== null && value !== undefined && value !== '';
        row.item.visible = visible;
        if (!visible)
            return;
        row.title.text = title;
        row.value.text = value;
    }

    _panelText(state) {
        switch (state.state) {
        case 'discharging':
            return Format.formatDuration(state.timeToEmpty) ?? '—';
        case 'charging':
            if (!this._settings.get_boolean('show-time-to-full'))
                return _('Charging');
            return Format.formatDuration(state.timeToFull) ?? '—';
        case 'fully-charged':
            return _('Full');
        case 'pending-charge':
            return _('Plugged in');
        case 'empty':
            return _('Empty');
        default:
            return '—';
        }
    }

    _stateLabel(state) {
        switch (state) {
        case 'charging':
            return _('Charging');
        case 'discharging':
            return _('Discharging');
        case 'fully-charged':
            return _('Fully charged');
        case 'pending-charge':
            return _('Plugged in, not charging');
        case 'empty':
            return _('Battery empty');
        default:
            return _('Unknown');
        }
    }

    _updateMenu(state) {
        const rows = this._rows;
        const charging = state.state === 'charging';
        const discharging = state.state === 'discharging';

        this._setRow(rows.status, _('Status'), this._stateLabel(state.state));
        this._setRow(rows.charge, _('Charge'), Format.formatPercent(state.percentage));

        if (discharging) {
            this._setRow(rows.time, _('Time remaining'),
                Format.formatDuration(state.timeToEmpty));
        } else if (charging) {
            this._setRow(rows.time, _('Time until full'),
                Format.formatDuration(state.timeToFull));
        } else {
            this._setRow(rows.time, '', null);
        }

        if (state.energyRate !== null) {
            this._setRow(rows.power,
                charging ? _('Charging power') : _('Power draw'),
                Format.formatPower(state.energyRate));
        } else {
            this._setRow(rows.power, '', null);
        }

        let energyText = null;
        if (state.energy !== null && state.energyFull !== null && state.energyFull > 0) {
            energyText = `${Format.formatEnergy(state.energy)} / ` +
                `${Format.formatEnergy(state.energyFull)}`;
        } else if (state.energy !== null) {
            energyText = Format.formatEnergy(state.energy);
        }
        this._setRow(rows.energy, _('Energy'), energyText);

        this._setRow(rows.health, _('Battery health'),
            state.capacity !== null ? Format.formatPercent(state.capacity) : null);
    }

    _sync() {
        if (this._destroyed)
            return;

        const state = this._monitor.state;
        const showIcon = this._settings.get_boolean('show-icon');
        const showPercentage = this._settings.get_boolean('show-percentage');

        // Hide the whole indicator on machines without a battery.
        this.container.visible = state.present;

        this._icon.visible = showIcon;
        this._icon.icon_name = Format.iconNameForState(state);

        const panelText = state.present ? this._panelText(state) : '';
        this._label.text = panelText;
        this._label.visible = panelText !== '';

        const percentText = Format.formatPercent(state.percentage);
        this._percentLabel.text = percentText ?? '';
        this._percentLabel.visible = showPercentage && percentText !== null;

        this.accessible_name = panelText !== ''
            ? `${_('Battery time')}: ${panelText}`
            : _('Battery time');

        this._updateMenu(state);
    }

    destroy() {
        if (this._destroyed) {
            return;
        }
        this._destroyed = true;

        this._settings?.disconnectObject(this);
        this._settings = null;

        if (this._monitor) {
            this._monitor.disconnectObject(this);
            this._monitor.stop();
            this._monitor = null;
        }

        this._rows = null;
        this._extension = null;

        // PanelMenu.Button takes care of destroying the menu itself.
        super.destroy();
    }
});

export default class BatteryTimeExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new BatteryIndicator(this);
        this._addIndicator();
        this._settings.connectObject(
            'changed::panel-position', this._onPositionChanged.bind(this),
            this);
    }

    disable() {
        this._settings?.disconnectObject(this);
        this._settings = null;

        this._indicator?.destroy();
        this._indicator = null;
    }

    _positionFor(box) {
        // Left/center sections append after existing items; the right section
        // inserts at index 0 so the indicator sits next to the system icons.
        return box === 'right' ? 0 : -1;
    }

    _addIndicator() {
        const box = this._settings.get_string('panel-position');
        Main.panel.addToStatusArea(this.uuid, this._indicator,
            this._positionFor(box), box);
    }

    _onPositionChanged() {
        // Recreate the indicator so it is placed using the panel's public API.
        this._indicator.destroy();
        this._indicator = new BatteryIndicator(this);
        this._addIndicator();
    }
}
