// SPDX-License-Identifier: GPL-3.0-or-later
//
// Preferences for the Battery Time extension.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {
    ExtensionPreferences,
    gettext as _,
} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const POSITIONS = ['left', 'center', 'right'];

export default class BatteryTimePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: _('Battery Time'),
            icon_name: 'battery-good-symbolic',
        });
        window.add(page);

        const displayGroup = new Adw.PreferencesGroup({
            title: _('Top Bar'),
            description: _('Choose what the battery indicator shows in the top bar.'),
        });
        page.add(displayGroup);

        const iconRow = new Adw.SwitchRow({
            title: _('Show icon'),
            subtitle: _('Display a battery level icon next to the time.'),
        });
        settings.bind('show-icon', iconRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(iconRow);

        const percentageRow = new Adw.SwitchRow({
            title: _('Show percentage'),
            subtitle: _('Show the battery percentage next to the remaining time.'),
        });
        settings.bind('show-percentage', percentageRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(percentageRow);

        const timeToFullRow = new Adw.SwitchRow({
            title: _('Show time until full while charging'),
            subtitle: _('When disabled, the word “Charging” is shown instead.'),
        });
        settings.bind('show-time-to-full', timeToFullRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(timeToFullRow);

        const positionGroup = new Adw.PreferencesGroup({
            title: _('Placement'),
        });
        page.add(positionGroup);

        const positionRow = new Adw.ComboRow({
            title: _('Top bar section'),
            model: Gtk.StringList.new([_('Left'), _('Center'), _('Right')]),
        });
        const current = POSITIONS.indexOf(settings.get_string('panel-position'));
        positionRow.selected = current >= 0 ? current : POSITIONS.indexOf('right');
        positionRow.connect('notify::selected', () => {
            const position = POSITIONS[positionRow.selected] ?? 'right';
            if (settings.get_string('panel-position') !== position)
                settings.set_string('panel-position', position);
        });
        positionGroup.add(positionRow);
    }
}
