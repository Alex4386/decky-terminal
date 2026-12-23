# Steam in Game Mode without a GPU or a sign-in, for screenshots of the plugin (scripts/steam-screens.sh).
# Steam itself is downloaded from Valve when the container starts.
FROM debian:trixie-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN sed -i 's/Components: main/Components: main contrib non-free non-free-firmware/' /etc/apt/sources.list.d/debian.sources \
  && dpkg --add-architecture i386 && apt-get update \
  && echo steam steam/question select "I AGREE" | debconf-set-selections \
  && echo steam steam/license note '' | debconf-set-selections \
  && apt-get install -y --no-install-recommends steam-installer steam-libs-i386 steam-libs-amd64 \
    libgl1-mesa-dri libgl1-mesa-dri:i386 mesa-vulkan-drivers mesa-vulkan-drivers:i386 \
    xvfb openbox dbus-x11 xdotool scrot socat ca-certificates curl file procps python3 fontconfig \
    fonts-dejavu-core fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash deck \
  # Steam's installer asks for confirmation in a dialog
  && printf '#!/bin/sh\nexit 0\n' > /usr/local/bin/zenity && chmod 755 /usr/local/bin/zenity \
  # the same prompt in every screenshot
  && echo "PS1='deck@steamdeck:\w\$ '" > /home/deck/.bashrc && cp /home/deck/.bashrc /home/deck/.bash_profile \
  && chown deck: /home/deck/.bashrc /home/deck/.bash_profile
COPY start.sh /start.sh
CMD ["/start.sh"]
