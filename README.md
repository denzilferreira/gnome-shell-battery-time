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

## Data sources

1. UPower's `DisplayDevice` over D-Bus (`org.freedesktop.UPower`), which
   aggregates all batteries and provides smoothed time estimates.
2. If UPower is unavailable or gives no estimate, the extension computes an
   estimate from `/sys/class/power_supply`.

## Install

Copy this directory to `~/.local/share/gnome-shell/extensions/battery-time@ferreira.local`,
compile the schema, and enable it:

```sh
glib-compile-schemas schemas/
gnome-extensions enable battery-time@ferreira.local
```

Then log out and back in (or restart the shell) if the extension was installed
while the session was already running.

## License

Battery Time is free software licensed under the GNU General Public License,
version 3 or (at your option) any later version. See [LICENSE](LICENSE).
