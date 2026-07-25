import GObject from 'gi://GObject';
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

const QuickSettingsMenu = Main.panel.statusArea.quickSettings;

const FullscreenModeToggle = GObject.registerClass({
    GTypeName: 'FullscreenModeToggle',
}, class FullscreenModeToggle extends QuickSettings.QuickMenuToggle {
    _init(extension, settings) {
        super._init({
            title: 'Fullscreen Mode',
            toggleMode: true,
        });

        this._settings = settings;

        this.set({iconName: 'video-display-symbolic'});
        this.menu.setHeader(
            'video-display-symbolic',
            'Fullscreen Mode',
            'Adjust brightness, volume, and Bluetooth in fullscreen video',
        );

        this._settings.bind(
            'extension-enabled',
            this,
            'checked',
            Gio.SettingsBindFlags.DEFAULT,
        );

        const optionsSection = new PopupMenu.PopupMenuSection();

        const brightnessItem = new PopupMenu.PopupSwitchMenuItem(
            'Raise brightness',
            this._settings.get_boolean('enable-brightness'),
        );
        this._settings.bind(
            'enable-brightness',
            brightnessItem,
            'state',
            Gio.SettingsBindFlags.DEFAULT,
        );
        optionsSection.addMenuItem(brightnessItem);

        const volumeItem = new PopupMenu.PopupSwitchMenuItem(
            'Raise volume',
            this._settings.get_boolean('enable-volume'),
        );
        this._settings.bind(
            'enable-volume',
            volumeItem,
            'state',
            Gio.SettingsBindFlags.DEFAULT,
        );
        optionsSection.addMenuItem(volumeItem);

        const bluetoothItem = new PopupMenu.PopupSwitchMenuItem(
            'Toggle Bluetooth',
            this._settings.get_boolean('enable-bluetooth'),
        );
        this._settings.bind(
            'enable-bluetooth',
            bluetoothItem,
            'state',
            Gio.SettingsBindFlags.DEFAULT,
        );
        optionsSection.addMenuItem(bluetoothItem);

        const boostItem = new PopupMenu.PopupSwitchMenuItem(
            'Boost volume to 150%',
            this._settings.get_boolean('enable-volume-boost'),
        );
        this._settings.bind(
            'enable-volume-boost',
            boostItem,
            'state',
            Gio.SettingsBindFlags.DEFAULT,
        );
        optionsSection.addMenuItem(boostItem);

        this.menu.addMenuItem(optionsSection);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const settingsItem = this.menu.addAction(
            'Extension Settings',
            () => extension.openPreferences(),
        );
        settingsItem.visible = Main.sessionMode.allowSettings;
        this.menu._settingsActions[extension.uuid] = settingsItem;
    }
});

export const FullscreenModeIndicator = GObject.registerClass({
    GTypeName: 'FullscreenModeIndicator',
}, class FullscreenModeIndicator extends QuickSettings.SystemIndicator {
    _init(extension) {
        super._init();

        this._settings = extension._settings;

        this._indicator = this._addIndicator();
        this._indicator.icon_name = 'video-display-symbolic';

        this._toggle = new FullscreenModeToggle(extension, this._settings);
        this.quickSettingsItems.push(this._toggle);

        this._settings.connectObject(
            'changed::extension-enabled',
            () => this._syncIndicator(),
            this,
        );

        this._syncIndicator();
        QuickSettingsMenu.addExternalIndicator(this);
    }

    _syncIndicator() {
        const enabled = this._settings.get_boolean('extension-enabled');
        this._indicator.opacity = enabled ? 255 : 100;
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._toggle.destroy();
        this._indicator.destroy();
        super.destroy();
    }
});
