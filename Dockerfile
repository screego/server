# Builds RoomCast from source (UI + server) into a minimal image.
# Used by docker-compose.yml (local) and docker-compose.prod.yml (git).
# Release images are built by goreleaser with Dockerfile.release.

FROM node:25-alpine AS ui
WORKDIR /src/ui
RUN command -v yarn >/dev/null || npm install -g yarn@1.22.22
COPY ui/package.json ui/yarn.lock ./
RUN yarn install --frozen-lockfile --network-timeout 600000
COPY ui/ ./
RUN yarn build

FROM golang:1.26-alpine AS server
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=ui /src/ui/build ./ui/build
ARG VERSION=dev
ARG COMMIT=unknown
RUN CGO_ENABLED=0 go build -tags "netgo osusergo" \
    -ldflags "-s -w -X main.version=${VERSION} -X main.commitHash=${COMMIT} -X main.mode=prod" \
    -o /roomcast . \
    && mkdir -p /data

FROM scratch
COPY --from=server /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=server /roomcast /roomcast
COPY --from=server --chown=1001:1001 /data /data
ENV ROOMCAST_DATA_DIR=/data
VOLUME /data
USER 1001
EXPOSE 3478/tcp
EXPOSE 3478/udp
EXPOSE 5050
WORKDIR "/"
ENTRYPOINT [ "/roomcast" ]
CMD ["serve"]
