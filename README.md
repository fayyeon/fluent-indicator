<div align="center">

# **Fluent Indicator**
Replace GNOME’s native volume and brightness OSD with a Windows 11 Fluent Design indicator featuring Mica blur, adaptive icons, and fly-in/fly-out animations.
</div>

## Install

Clone the repository into your GNOME Shell extensions directory, compile the settings schema, then enable the extension:

```sh
mkdir -p "$HOME/.local/share/gnome-shell/extensions"
git clone https://github.com/fayyeon/fluent-indicator.git \
  "$HOME/.local/share/gnome-shell/extensions/fluent-indicator@fayyeon.github.io"
glib-compile-schemas \
  "$HOME/.local/share/gnome-shell/extensions/fluent-indicator@fayyeon.github.io/schemas"
gnome-extensions enable fluent-indicator@fayyeon.github.io
```

Sign out and back in to load the extension. Open GNOME Extensions and select **Fluent Indicator** to configure **Reduce animations** and **Reduce transparency**. The extension declares support for GNOME Shell 45–51.

## Files

- `extension.js` intercepts volume and brightness OSD events and renders the Fluent Design indicator with Mica blur, adaptive icons, accent/overdrive bar, and fly-in/fly-out animations.
- `prefs.js` provides the extension settings page and About dialog.
- `schemas/org.gnome.shell.extensions.fluent-indicator.gschema.xml` defines the saved settings.
- `stylesheet.css` styles the Light and Dark Fluent indicator surfaces.
- `metadata.json` contains the extension ID and GNOME Shell compatibility list.

## License
Licensed under the [GNU General Public License v3.0](LICENSE).
