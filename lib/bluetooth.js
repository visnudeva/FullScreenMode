import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const RFKILL_BUS = 'org.gnome.SettingsDaemon.Rfkill';
const RFKILL_PATH = '/org/gnome/SettingsDaemon/Rfkill';
const RFKILL_IFACE = 'org.gnome.SettingsDaemon.Rfkill';
const DBUS_PROPERTIES = 'org.freedesktop.DBus.Properties';

export class BluetoothController {
    _proxy = null;

    open() {
        if (this._proxy)
            return this.isAvailable();

        try {
            this._proxy = Gio.DBusProxy.new_for_bus_sync(
                Gio.BusType.SESSION,
                Gio.DBusProxyFlags.NONE,
                null,
                RFKILL_BUS,
                RFKILL_PATH,
                DBUS_PROPERTIES,
                null,
            );
        } catch {
            this._proxy = null;
        }

        return this.isAvailable();
    }

    close() {
        this._proxy = null;
    }

    _getProperty(name) {
        if (!this._proxy)
            return null;

        try {
            const [variant] = this._proxy.call_sync(
                'Get',
                new GLib.Variant('(ss)', [RFKILL_IFACE, name]),
                Gio.DBusCallFlags.NONE,
                -1,
                null,
            ).deepUnpack();
            return variant.unpack();
        } catch {
            return null;
        }
    }

    isAvailable() {
        return this._getProperty('BluetoothHasAirplaneMode') === true;
    }

    isAirplaneMode() {
        if (!this.open())
            return null;

        return this._getProperty('BluetoothAirplaneMode') === true;
    }

    setAirplaneMode(enabled) {
        if (!this.open())
            return false;

        try {
            this._proxy.call_sync(
                'Set',
                new GLib.Variant('(ssv)', [
                    RFKILL_IFACE,
                    'BluetoothAirplaneMode',
                    new GLib.Variant('b', enabled),
                ]),
                Gio.DBusCallFlags.NONE,
                -1,
                null,
            );
            return true;
        } catch {
            return false;
        }
    }

    enable() {
        return this.setAirplaneMode(false);
    }

    disable() {
        return this.setAirplaneMode(true);
    }
}
