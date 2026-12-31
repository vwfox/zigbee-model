# The Zigbee runtime as an image (ghcr.io/vwfox/zigbee-bridge), built by build-image.sh for amd64
# and arm64. The runtime drives the coordinator itself through zigbee-herdsman (as a driver only);
# Zigbee2MQTT does not run. The base is the Zigbee2MQTT image for its zigbee-herdsman and
# serialport, native and built for every platform (HERDSMAN=/app/node_modules/zigbee-herdsman).
# What the runtime adds (@emfts/core, @ddsr/*, mqtt) is pure JavaScript, installed by
# build-image.sh on the build machine (container/package.json) and copied in as it is.
FROM docker.io/koenkk/zigbee2mqtt:2.14.3
WORKDIR /opt/zigbee-model
COPY .image/node_modules ./node_modules
COPY model ./model
COPY out/catalog-ikea.ecore ./out/catalog-ikea.ecore
COPY src ./src
# the data: coordinator backup (with the network key), devices paired here, DDSR tags, and the
# Zigbee2MQTT database and configuration the network was taken over from (/data/z2m)
ENV NODE_ENV=production HTTP_PORT=8090 Z2M_DATA=/data/z2m OWN_DB=/data/devices.db BACKUP=/data/coordinator_backup.json \
    DDSR_TAGS_FILE=/data/ddsr-tags.json HERDSMAN=/app/node_modules/zigbee-herdsman
VOLUME /data
EXPOSE 8090
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--experimental-strip-types", "--no-warnings", "src/runtime/main.ts"]
