# Reverse proxy

Presentatoren hebben https nodig om hun scherm te delen. Zet daarom een reverse proxy met TLS
voor RoomCast en zet `ROOMCAST_TRUST_PROXY_HEADERS=true`.

## Caddy (eenvoudigst, regelt zelf certificaten)

```caddyfile
roomcast.example.com {
    reverse_proxy 127.0.0.1:5050
}
```

Voor een intern netwerk zonder publieke domeinnaam kun je `tls internal` gebruiken; installeer
dan het Caddy-rootcertificaat op de laptops.

## nginx

### At root path

```nginx
upstream roomcast {
  # Set this to the address configured in
  # ROOMCAST_SERVER_ADDRESS. Default 5050
  server 127.0.0.1:5050;
}

server {
  listen 80;

  # Here goes your domain / subdomain
  server_name roomcast.example.com;

  location / {
    # Proxy to roomcast
    proxy_pass         http://roomcast;
    proxy_http_version 1.1;

    # Set headers for proxying WebSocket
    proxy_set_header   Upgrade $http_upgrade;
    proxy_set_header   Connection "upgrade";
    proxy_redirect     http:// $scheme://;

    # Set proxy headers
    proxy_set_header   X-Real-IP $remote_addr;
    proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;

    # The proxy must preserve the host because roomcast verifies it with the origin
    # for WebSocket connections
    proxy_set_header   Host $http_host;
  }
}
```

### At a sub path

```nginx
upstream roomcast {
  # Set this to the address configured in
  # ROOMCAST_SERVER_ADDRESS. Default 5050
  server 127.0.0.1:5050;
}

server {
  listen 80;

  # Here goes your domain / subdomain
  server_name roomcast.example.com;

  location /roomcast/ {
    rewrite ^/roomcast(/.*) $1 break;
  
    # Proxy to roomcast
    proxy_pass         http://roomcast;
    proxy_http_version 1.1;

    # Set headers for proxying WebSocket
    proxy_set_header   Upgrade $http_upgrade;
    proxy_set_header   Connection "upgrade";
    proxy_redirect     http:// $scheme://;

    # Set proxy headers
    proxy_set_header   X-Real-IP $remote_addr;
    proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;

    # The proxy must preserve the host because roomcast verifies it with the origin
    # for WebSocket connections
    proxy_set_header   Host $http_host;
  }
}
```

## Apache (httpd)

The following modules are required:

* mod_proxy
* mod_proxy_wstunnel
* mod_proxy_http

### At root path

```apache
<VirtualHost *:80>
    ServerName roomcast.example.com
    Keepalive On

    # The proxy must preserve the host because roomcast verifies it with the origin
    # for WebSocket connections
    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "https"

    # Replace 5050 with the port defined in ROOMCAST_SERVER_ADDRESS.
    # Default 5050

    # Proxy web socket requests to /stream
    ProxyPass "/stream" ws://127.0.0.1:5050/stream retry=0 timeout=5

    # Proxy all other requests to /
    ProxyPass "/" http://127.0.0.1:5050/ retry=0 timeout=5

    ProxyPassReverse / http://127.0.0.1:5050/
</VirtualHost>
```

### At a sub path

```apache
<VirtualHost *:80>
    ServerName roomcast.example.com
    Keepalive On

    Redirect 301 "/roomcast" "/roomcast/"

    # The proxy must preserve the host because roomcast verifies it with the origin
    # for WebSocket connections
    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "https"

    # Proxy web socket requests to /stream
    ProxyPass "/roomcast/stream" ws://127.0.0.1:5050/stream retry=0 timeout=5

    # Proxy all other requests to /
    ProxyPass "/roomcast/" http://127.0.0.1:5050/ retry=0 timeout=5
    #                 ^- !!trailing slash is required!!

    ProxyPassReverse /roomcast/ http://127.0.0.1:5050/
</VirtualHost>
```
