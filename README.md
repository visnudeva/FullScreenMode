
# <img src="https://github.com/visnudeva/FullScreenMode/blob/main/docs/assets/logo.png?raw=true" width="100"> Fullscreen Mode

<table>
  <tr>
    <td>
      <strong>A GNOME Shell extension that sets the scene for fullscreen video.</strong><br>
      Automatically raises brightness, adjusts volume, and can toggle Bluetooth when you enter fullscreen media,<br>
      then restores your previous settings when you exit.<br>
      Control everything from Quick Settings or the preferences window.
    </td>
    <td>
      <img src="https://github.com/visnudeva/FullScreenMode/blob/main/docs/assets/Screenshot.png?raw=true" width="600">
    </td>
  </tr>
</table>

## Features

- **Automatic Detection**: Detects fullscreen media instantly
- **Max Brightness**: Sets brightness to 100% during fullscreen video for optimal viewing
- **Volume Control**: Applies a configurable target volume, with optional 150% boost from Quick Settings
- **Bluetooth Toggle**: Optionally turns Bluetooth on in fullscreen and off after a delay when you leave
- **Seamless Restoration**: Restores your previous brightness, volume, and Bluetooth state
- **Quick Settings Menu**: Enable or disable features without opening preferences
- **Wide Compatibility**: Works with major video players, browsers, and streaming services

### Supported Applications

- **Video Players**: VLC, MPV, Celluloid, Totem, SMPlayer, Rhythmbox, Clementine, Audacious
- **Browsers**: Firefox, Chrome, Chromium, Brave, Zen, Waterfox, LibreWolf, Floorp
- **Streaming Services**: YouTube, Netflix, Prime Video, Disney+, Hulu, Twitch
- **Media Centers**: Jellyfin, Plex, Kodi, Stremio, Emby, Plexamp

## Installation

### From GNOME Extensions (Recommended)

Once published, install directly from [extensions.gnome.org](https://extensions.gnome.org/).

### Manual Installation

Download the .zip file, extract

```bash
# Copy to local extensions directory
cp -r FullScreenMode-main ~/.local/share/gnome-shell/extensions/fullscreen-mode@visnudeva.github.io

# Enable the extension
gnome-extensions enable fullscreen-mode@visnudeva.github.io

# Restart GNOME Shell (Wayland: log out and back in, X11: Alt+F2, type 'r')
```

## How It Works

1. Monitors the active window for fullscreen video playback
2. Stores your current brightness, volume, and Bluetooth state when entering fullscreen video
3. Applies enabled adjustments (max brightness, target volume, Bluetooth on)
4. Restores your previous settings when exiting fullscreen (Bluetooth can wait for a configurable delay)

## Configuration

Open **Extensions → Fullscreen Mode → Settings**, or use the Quick Settings menu:

- **Raise brightness** — set brightness to maximum in fullscreen video mode
- **Raise volume** — change output volume when fullscreen video mode is active
- **Target volume (%)** — output volume level to apply in fullscreen (default 75%)
- **Boost volume to 150%** — boost output volume from Quick Settings while in fullscreen
- **Toggle Bluetooth** — turn Bluetooth on in fullscreen and off when exiting
- **Off delay** — wait 1, 5, 10, or 15 minutes before turning Bluetooth off, or keep it on

## Troubleshooting

**Extension not working?**
- Ensure the extension is enabled: `gnome-extensions list --enabled`
- Check logs: `journalctl -f | grep -i "fullscreen"`
- Restart GNOME Shell after installation

**Brightness or volume not restoring?**
- Make sure the matching feature toggle is enabled
- Manually adjust brightness/volume before entering a video if issues persist

**Bluetooth not turning off?**
- Check the **Off delay** setting — “Keep on” will leave Bluetooth enabled
- Confirm **Toggle Bluetooth** is enabled in settings or Quick Settings

## Requirements

- GNOME Shell 48–50
- Software brightness control (standard on most laptops)

## License

GNU General Public License v2.0 or later. See the [LICENSE](LICENSE) file for details.

## Contributing

Issues and pull requests welcome at [GitHub](https://github.com/visnudeva/FullScreenMode).
