# zigbee-model

Ecore model of Zigbee devices, without Zigbee2MQTT in between.

- `model/zigbee.ecore` - hand-written base metamodel. Capabilities (`OnOff`, `Level`,
  `ColorTemperature`, `Identify`, `Battery`, ...) are abstract interfaces with state
  (EAttributes) and behaviour (EOperations). `Device` carries the network identity.
- `out/catalog-<name>.ecore` - generated catalog. Per distinct building block call one
  capability subclass (arguments in the `zigbee.extend` annotation), per device definition
  one EClass whose `eSuperTypes` combine `Device` and those capabilities.
- Attribute building blocks (`numeric`, `binary`, `enumLookup`, `text`) describe one ZCL
  attribute each. Their subclass of `ZclAttribute` declares that single EAttribute (EInt/EDouble,
  EBoolean, generated EEnum, EString; read-only unless access allows SET); cluster, attribute,
  unit, range and scale are in its `zigbee.attribute` annotation.
- Tuya datapoint blocks (`dpNumeric`, `dpBinary`, `dpEnumLookup`) are handled like the ZCL ones.
- Vendor wrappers such as `smartPlugChildLock()` are inlined: when a wrapper's own body calls
  attribute blocks, those calls replace it (`via` in the annotations).
- Attribute name clashes inside a device get a device-specific copy with a numbered name;
  semantic capabilities keep the plain name.
- `out/report-<name>.md` - coverage: legacy definitions, unmapped building blocks.

- `model/zcl.ecore` - metamodel of the Zigbee Cluster Library: data types (with encoding and
  size), manufacturers, clusters, attributes, commands and their parameters.
- `out/zcl.xmi` - ZCL instance imported from zigbee-herdsman's definitions plus the custom
  clusters device definitions declare (`deviceAddCustomCluster`). A generic codec will encode
  and decode frames from it; herdsman stays only as the EZSP driver.

- Capabilities in `zigbee.ecore` are bound to the ZCL model with `zigbee.zcl` annotations whose
  `references` point into `zcl.xmi` (e.g. `OnOff.state` -> `genOnOff.onOff`, `Level.moveToLevel()`
  -> `genLevelCtrl.moveToLevelWithOnOff()`). Details carry the value transform
  (`divide:100`, `bit:0`, `lux`, `lookup:...`, `multiplier-divisor`) and the parameter mapping
  (`transtime=transition*10`).
- `src/codec/` - generic ZCL codec driven by `zcl.xmi`: frame header, cluster commands with
  parameter conditions, foundation read/write/report/configure reporting/default response.
  `npm test` checks it byte for byte against reference frames made with zigbee-herdsman
  (`test/make-vectors.cjs`, run inside the Zigbee2MQTT container).

Behaviour is not generated. A runtime attaches one delegate per base capability
(invocation and setting delegates) and reads the parameters from the annotations.

## Generate

    npm install
    npm run catalog -- ikea     # one vendor
    npm run catalog -- all      # every vendor
    npm run verify -- ikea LED2101G4 E2201   # reload, validate, show devices
    npm run zcl                 # import the ZCL model into out/zcl.xmi
    npm run zcl-check -- all    # do catalog attributes resolve against the ZCL model?
    npm test                    # codec against herdsman reference frames

Input is `upstream/` (not versioned): `package.json` and `dist/` of
zigbee-herdsman-converters and the ZCL definitions of zigbee-herdsman, copied from the
Zigbee2MQTT container on the Pi 3:

    ssh pi@192.168.60.106 'sudo docker exec zigbee2mqtt sh -c "cd /app/node_modules/zigbee-herdsman-converters && tar -cf - package.json dist/devices dist/lib"' | tar -xf - -C upstream/
    mkdir -p upstream/zigbee-herdsman
    ssh pi@192.168.60.106 'sudo docker exec zigbee2mqtt sh -c "cd /app/node_modules/zigbee-herdsman && tar -cf - package.json dist/zspec/zcl"' | tar -xf - -C upstream/zigbee-herdsman/

The compiled files are parsed with the TypeScript compiler API, never executed:
executing them would turn `ikeaLight({colorTemp: true})` into functions and lose the arguments.

## Files

| File | Role |
|---|---|
| `src/parse-definitions.ts` | Finds device definitions and their `extend` calls with literal arguments |
| `src/capability-map.ts` | Maps building block functions to base capabilities (the only hand-maintained table) |
| `src/attribute-blocks.ts` | EAttributes and shared EEnums for the attribute building blocks |
| `src/resolve-wrappers.ts` | Inlines vendor wrapper functions that call attribute blocks |
| `src/build-catalog.ts` | Builds the catalog EPackage with EMFTs |
| `src/main.ts` | CLI, writes catalog and report |
| `src/zcl-import.ts` | Builds out/zcl.xmi from herdsman's cluster, foundation and enum definitions |
| `src/zcl-check.ts` | Checks catalog attribute references against the ZCL model |
| `src/verify.ts` | Reloads a catalog with EMFTs, runs the Ecore validator |

## Runtime (`src/runtime/`)

Takes over the existing Zigbee network from Zigbee2MQTT and serves the device objects.

- `driver.ts` - zigbee-herdsman as pure driver (ASH/EZSP, network). Network parameters come
  only from the coordinator backup, so the adapter resumes the network instead of forming one.
  Our codec builds and parses every ZCL frame; herdsman carries bytes.
- `model.ts` - loads zcl.xmi, zigbee.ecore and the catalog; one dynamic EObject per paired
  device from the Zigbee2MQTT `database.db`, typed by the catalog class of its model id.
- `delegate.ts` - the single generic delegate: EOperations go out through their `zigbee.zcl`
  bindings, incoming reports and commands set the bound EAttributes (with transforms).
- `main.ts` - HTTP API: `GET /devices`, `GET /devices/<name>`, `POST /devices/<name>/<operation>`
  (JSON body = arguments), `POST /devices/<name>/refresh`, `POST /permit-join`.
- `../emfts-id-cache.ts` - workaround for eclipse-fennec/emf.ts#132 (quadratic ID lookup).

On the Pi 3 it runs as container `zigbee-runtime` from the Zigbee2MQTT image (Node 24 and
herdsman are already there), code in `/opt/zigbee-model`, port 8090. Zigbee2MQTT is stopped;
only one process may open the dongle. Not yet implemented: interview of newly joined devices.

    npm test                                         # codec
    Z2M_DB_DIR=<dir> node --experimental-strip-types --test test/runtime.test.ts

## DDSR (`src/runtime/ddsr.ts`)

With `DDSR_BROKER` set, the runtime registers with a DDSR broker (eclipse-fennec/emf.services)
after start and withdraws on shutdown; it retries every 30 s until the broker answers.

- Contracts: every capability of `zigbee.ecore` with state or operations becomes a
  `ServiceInterface` `zigbee.<Capability>` 1.0.0; its EOperations become operations with typed
  parameters, plus `getState` whose return `eType` is the capability EClass (referenced by
  namespace URI `urn:zigbee-model:core:1.0#//...`, the broker refuses file-relative hrefs).
- Implementations: one per device (`zigbee:<ieee>`), each under its own provider (the broker takes
  one implementation per call), REST flavor `DDSR_ADVERTISE` + `/devices/<ieee>`.
- Changing a contract's content without changing its version creates a second catalog entry with
  the same name and version.

## In the portal

`build-image.sh [--push]` builds `ghcr.io/vwfox/zigbee-bridge:<version>` for amd64 and arm64 on the
Zigbee2MQTT image (zigbee-herdsman, serialport); the runtime's own packages (`container/package.json`)
are pure JavaScript and installed on the build machine. The package is `apps/zigbee/zigbee.xmi` in
vwfox/portal-catalog: the stick as `hostAccess` (setting `serialPort`), the data in the volume
(`/data`: `coordinator_backup.json`, `devices.db`, `ddsr-tags.json`, `z2m/database.db`,
`z2m/configuration.yaml`), the API behind the route `api` of the gateway (permission
`zigbee.devices:use`).

With `DDSR_TOKEN_URI` set (`src/runtime/portal.ts`) the runtime registers with a client-credentials
token of its own client (`DDSR_CLIENT_ID`, secret in `DDSR_SECRET_FILE`), names that client as
provider and puts a `BearerTokenScheme` (`DDSR_ISSUER`, `DDSR_AUDIENCE`) on every REST flavor.
Without it nothing changes.
