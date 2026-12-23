#!/bin/sh
set -eu

CERT=/etc/nginx/ssl/doodlerelay.crt
KEY=/etc/nginx/ssl/doodlerelay.key

mkdir -p /etc/nginx/ssl

if [ ! -s "$CERT" ] || [ ! -s "$KEY" ]; then
  if ! command -v openssl >/dev/null 2>&1; then
    apk add --no-cache openssl >/dev/null
  fi
  echo "No TLS certificate found. Creating a self-signed certificate..."
  openssl req -x509 -nodes -newkey rsa:2048 \
    -keyout "$KEY" -out "$CERT" -days 3650 \
    -subj "/CN=doodlerelay" >/dev/null 2>&1
fi

exec nginx -g 'daemon off;'
