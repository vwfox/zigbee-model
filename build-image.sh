#!/usr/bin/env bash
# build-image.sh [--push]: builds ghcr.io/vwfox/zigbee-bridge:<version> (version from package.json) for amd64 and arm64, checks the architecture of both images and, with --push,
# pushes the multi-arch index. Single stage on purpose: podman took the layers of one platform
# for the other with a stage FROM --platform=$BUILDPLATFORM.
set -euo pipefail
cd "$(dirname "$0")"
# the image is named for what it is, a bridge (or controller), not after the repository
name=zigbee-bridge
version=$(node -p "require('./package.json').version")
image=ghcr.io/vwfox/$name:$version
# the runtime's own packages, pure JavaScript, for every platform alike (see Containerfile)
rm -rf .image && mkdir -p .image
cp container/package.json .image/
(cd .image && npm install --omit=dev --no-audit --no-fund --no-package-lock --silent)
if find .image/node_modules -name '*.node' -o -name binding.gyp | grep -q .; then
  echo "a package with native code: it cannot be copied into the image for both platforms" >&2; exit 1
fi
podman manifest rm "$image" >/dev/null 2>&1 || true
podman rmi "$image" >/dev/null 2>&1 || true
podman build --platform linux/amd64,linux/arm64 --manifest "$image" -f Containerfile .
for arch in amd64 arm64; do
  # the platform's entry of the local index by its digest, run as itself (qemu for the other one)
  digest=$(podman manifest inspect "$image" | node -e "
    const m = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    process.stdout.write(m.manifests.find((x) => x.platform.architecture === '$arch').digest)")
  id=$(podman images --digests --format '{{.ID}} {{.Digest}}' | awk -v d="$digest" '$2 == d && !found { print $1; found = 1 }')
  actual=$(podman run --rm "$id" uname -m)
  case "$arch:$actual" in amd64:x86_64|arm64:aarch64) echo "$arch: $actual" ;; *) echo "$arch image runs as $actual" >&2; exit 1 ;; esac
done
if [ "${1:-}" = --push ]; then
  podman manifest push --all "$image" "docker://$image"
  echo "pushed $image"
fi
