#!/bin/bash
# Runs in the container as root: a 1280x800 display with Steam in Game Mode on it
export DISPLAY=:0 LIBGL_ALWAYS_SOFTWARE=1
Xvfb :0 -screen 0 1280x800x24 -nolisten tcp &
until xdotool getdisplaygeometry > /dev/null 2>&1; do sleep .2; done
# Steam's debugger only listens on the container's loopback
socat TCP-LISTEN:9222,fork,reuseaddr TCP:127.0.0.1:8080 &
exec setpriv --reuid deck --regid deck --init-groups env HOME=/home/deck USER=deck PATH="/usr/local/bin:$PATH" \
  dbus-run-session -- sh -c 'openbox & exec /usr/games/steam -gamepadui -cef-force-gpu-disable -cef-enable-debugging'
