# Battery Time

A GNOME Shell extension that shows the estimated remaining battery time (or
time until full while charging) in the top bar.

- **Panel label**: `2h 5m` while discharging, or time until full while charging.
  Shows `Full`, `Plugged in`, `Empty`, or `—` when no estimate is available.
- **Icon**: matches GNOME's own battery level icon, including charging and
  plugged-in variants.
- **Click** for a menu with status, charge, remaining time, power draw, energy,
  and battery health.
- **Preferences** let you toggle the icon, percentage, and charging time, and
  pick the panel section (left/center/right).

## Screenshots

![Battery Time panel menu showing remaining time and battery details](screenshots/panel-menu.png)

![Battery Time preferences window](screenshots/preferences.png)

## Data sources

1. UPower's `DisplayDevice` over D-Bus (`org.freedesktop.UPower`), which
   aggregates all batteries and provides smoothed time estimates.
2. If UPower is unavailable or gives no estimate, the extension computes an
   estimate from `/sys/class/power_supply`.

## Install

### From source

```sh
git clone https://github.com/denzilferreira/gnome-shell-battery-time.git
cd gnome-shell-battery-time

# Install into your user extensions directory under the UUID declared in metadata.json
uuid=$(sed -n 's/^ *"uuid": *"\([^"]*\)".*/\1/p' metadata.json)
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"
mkdir -p "$dest"
cp -a extension.js batteryMonitor.js format.js prefs.js stylesheet.css \
    metadata.json schemas README.md LICENSE "$dest/"
glib-compile-schemas "$dest/schemas"

gnome-extensions enable "$uuid"
```

Then log out and back in (or restart the shell) if the extension was installed
while the session was already running.

Once published on extensions.gnome.org, it can also be installed through the
GNOME Extensions website or Extensions app.

## License

Battery Time is free software licensed under the GNU General Public License,
version 3 or (at your option) any later version. See [LICENSE](LICENSE).
