#!/bin/sh
set -eu

SSL_DIR=/etc/nginx/ssl
CERT=$SSL_DIR/doodlerelay.crt
KEY=$SSL_DIR/doodlerelay.key

mkdir -p "$SSL_DIR"

if [ ! -s "$CERT" ] || [ ! -s "$KEY" ]; then
  if ! command -v openssl >/dev/null 2>&1; then
    echo "Installing openssl..."
    apk add --no-cache openssl
  fi
  echo "No TLS certificate found. Creating a self-signed certificate..."
  openssl req -x509 -nodes -newkey rsa:2048 \
    -keyout "$KEY" -out "$CERT" -days 3650 \
    -subj "/CN=doodlerelay"
  chmod 600 "$KEY"
fi

if [ ! -s "$CERT" ] || [ ! -s "$KEY" ]; then
  echo "ERROR: TLS certificate was not created. Check that $SSL_DIR is writable." >&2
  exit 1
fi

exec nginx -g 'daemon off;'
