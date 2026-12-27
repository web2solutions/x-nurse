# 035/T-004: what an Ubuntu 24.04 server brings before the setup. Used by setup-drill.sh only.
FROM ubuntu:24.04
RUN apt-get -qq update \
  && DEBIAN_FRONTEND=noninteractive apt-get -qq install -y --no-install-recommends \
    curl dbus iproute2 netcat-openbsd openssh-client openssh-server procps shellcheck sudo systemd systemd-sysv \
  && rm -f /etc/ssh/ssh_host_* \
  && echo 'PasswordAuthentication yes' > /etc/ssh/sshd_config.d/50-cloud-init.conf \
  && systemctl enable ssh.service
STOPSIGNAL SIGRTMIN+3
CMD ["/bin/bash", "-c", "ssh-keygen -A && exec /sbin/init"]
