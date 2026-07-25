import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class FullscreenModePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const settingSignalIds = [];

        const connectSetting = (signal, callback) => {
            settingSignalIds.push(settings.connect(signal, callback));
        };

        window.connect('close-request', () => {
            for (const id of settingSignalIds)
                settings.disconnect(id);
            settingSignalIds.length = 0;
        });

        const page = new Adw.PreferencesPage({
            title: 'Fullscreen Mode',
            icon_name: 'video-display-symbolic',
        });
        window.add(page);

        const brightnessGroup = new Adw.PreferencesGroup({
            title: 'Brightness',
            description: 'Automatically raise screen brightness during fullscreen video',
        });
        page.add(brightnessGroup);

        const brightnessRow = new Adw.SwitchRow({
            title: 'Raise brightness',
            subtitle: 'Set brightness to maximum in fullscreen video mode',
            active: settings.get_boolean('enable-brightness'),
        });
        brightnessRow.connect('notify::active', () => {
            settings.set_boolean('enable-brightness', brightnessRow.get_active());
        });
        connectSetting('changed::enable-brightness', () => {
            brightnessRow.set_active(settings.get_boolean('enable-brightness'));
        });
        brightnessGroup.add(brightnessRow);

        const volumeGroup = new Adw.PreferencesGroup({
            title: 'Volume',
            description: 'Adjust output volume during fullscreen video',
        });
        page.add(volumeGroup);

        const volumeRow = new Adw.SwitchRow({
            title: 'Raise volume',
            subtitle: 'Change output volume when fullscreen video mode is active',
            active: settings.get_boolean('enable-volume'),
        });
        volumeRow.connect('notify::active', () => {
            settings.set_boolean('enable-volume', volumeRow.get_active());
        });
        connectSetting('changed::enable-volume', () => {
            volumeRow.set_active(settings.get_boolean('enable-volume'));
        });
        volumeGroup.add(volumeRow);

        const volumeSliderRow = new Adw.SpinRow({
            title: 'Target volume (%)',
            subtitle: 'Output volume level to apply in fullscreen',
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 100,
                step_increment: 5,
                page_increment: 10,
                value: Math.round(settings.get_double('fullscreen-volume') * 100),
            }),
            digits: 0,
        });
        volumeSliderRow.adjustment.connect('value-changed', () => {
            settings.set_double('fullscreen-volume', volumeSliderRow.adjustment.value / 100);
        });
        connectSetting('changed::fullscreen-volume', () => {
            volumeSliderRow.adjustment.value = Math.round(settings.get_double('fullscreen-volume') * 100);
        });
        volumeGroup.add(volumeSliderRow);

        const boostRow = new Adw.SwitchRow({
            title: 'Boost volume to 150%',
            subtitle: 'Manually boost output volume from Quick Settings while in fullscreen',
            active: settings.get_boolean('enable-volume-boost'),
        });
        boostRow.connect('notify::active', () => {
            settings.set_boolean('enable-volume-boost', boostRow.get_active());
        });
        connectSetting('changed::enable-volume-boost', () => {
            boostRow.set_active(settings.get_boolean('enable-volume-boost'));
        });
        volumeGroup.add(boostRow);

        const bluetoothGroup = new Adw.PreferencesGroup({
            title: 'Bluetooth',
            description: 'Automatically toggle Bluetooth with fullscreen video',
        });
        page.add(bluetoothGroup);

        const bluetoothRow = new Adw.SwitchRow({
            title: 'Toggle Bluetooth',
            subtitle: 'Turn Bluetooth on in fullscreen and off when exiting',
            active: settings.get_boolean('enable-bluetooth'),
        });
        bluetoothRow.connect('notify::active', () => {
            settings.set_boolean('enable-bluetooth', bluetoothRow.get_active());
        });
        connectSetting('changed::enable-bluetooth', () => {
            bluetoothRow.set_active(settings.get_boolean('enable-bluetooth'));
        });
        bluetoothGroup.add(bluetoothRow);

        const bluetoothDelayOptions = [
            {label: '1 minute', seconds: 60},
            {label: '5 minutes', seconds: 300},
            {label: '10 minutes', seconds: 600},
            {label: '15 minutes', seconds: 900},
            {label: 'Keep on', seconds: -1},
        ];
        const bluetoothDelayModel = new Gtk.StringList();
        for (const option of bluetoothDelayOptions)
            bluetoothDelayModel.append(option.label);

        const indexForDelay = seconds => {
            const exact = bluetoothDelayOptions.findIndex(o => o.seconds === seconds);
            if (exact >= 0)
                return exact;
            // Fall back to 5 minutes for legacy/custom values
            return 1;
        };

        const bluetoothDelayRow = new Adw.ComboRow({
            title: 'Off delay',
            subtitle: 'Wait before turning Bluetooth off after leaving fullscreen',
            model: bluetoothDelayModel,
            selected: indexForDelay(settings.get_int('bluetooth-off-delay')),
        });
        bluetoothDelayRow.connect('notify::selected', () => {
            const option = bluetoothDelayOptions[bluetoothDelayRow.selected];
            if (option)
                settings.set_int('bluetooth-off-delay', option.seconds);
        });
        connectSetting('changed::bluetooth-off-delay', () => {
            bluetoothDelayRow.selected = indexForDelay(settings.get_int('bluetooth-off-delay'));
        });
        bluetoothGroup.add(bluetoothDelayRow);
    }
}
