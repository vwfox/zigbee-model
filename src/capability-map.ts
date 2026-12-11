/**
 * Maps building block functions of zigbee-herdsman-converters to the
 * abstract capabilities of the base metamodel (model/zigbee.ecore).
 *
 * This table is the only hand-maintained link between the library and the
 * model. A function it does not know becomes UnmappedCapability, so the
 * catalog stays complete and the report shows what to add next.
 */
import type { ExtendCall } from './parse-definitions.ts';

/** Building blocks that describe a single ZCL attribute in their arguments. */
export const ATTRIBUTE_BLOCKS = new Set(['numeric', 'binary', 'enumLookup', 'text', 'dpNumeric', 'dpBinary', 'dpEnumLookup']);

const EXACT: Record<string, string[]> = {
  onOff: ['OnOff'],
  identify: ['Identify'],
  battery: ['Battery'],
  ikeaBattery: ['Battery'],
  windowCovering: ['WindowCovering'],
  iasZoneAlarm: ['IasZone'],
  occupancy: ['Occupancy'],
  illuminance: ['Illuminance'],
  temperature: ['Temperature'],
  humidity: ['Humidity'],
  pressure: ['Pressure'],
  thermostat: ['Thermostat'],
  electricityMeter: ['ElectricityMeter'],
  pm25: ['AirQuality'],
  co2: ['AirQuality'],
  ikeaVoc: ['AirQuality'],
  ikeaAirPurifier: ['Fan', 'AirQuality'],
  actionEnumLookup: ['ActionSource'],
  ikeaArrowClick: ['ActionSource'],
  ikeaDotsClick: ['ActionSource'],
  ikeaBilresaDouble: ['ActionSource'],
  bindCluster: ['DeviceSetup'],
  deviceEndpoints: ['DeviceSetup'],
  deviceAddCustomCluster: ['DeviceSetup'],
  linkQuality: ['DeviceSetup'],
  ota: ['DeviceSetup'],
  poll: ['DeviceSetup'],
  forcePowerSource: ['DeviceSetup'],
  tradfriRequestedBrightness: ['DeviceSetup'],
};

/** Ordered name rules for vendor variants such as tuyaLight or lumiOnOff. */
const RULES: Array<[RegExp, (call: ExtendCall) => string[]]> = [
  // Commands first: commandsOnOff is a remote sending on/off, not a switchable output.
  [/^commands/, () => ['ActionSource']],
  [/(Action|Actions|Click|MultiClick|Double|Commands?(On|Off|OnOff|LevelCtrl|ColorCtrl|Scenes|WindowCovering)?|CommandOn|CommandOff)$/, () => ['ActionSource']],
  [/Light$/, light],
  [/OnOff$/, () => ['OnOff']],
  [/Occupancy$/, () => ['Occupancy']],
  [/Battery$/, () => ['Battery']],
  [/(Temperature)$/, () => ['Temperature']],
  [/(Humidity)$/, () => ['Humidity']],
  [/(Illuminance)$/, () => ['Illuminance']],
  [/(Thermostat)$/, () => ['Thermostat']],
  [/(Voc|Pm25|Co2)$/, () => ['AirQuality']],
  [/(Fan|FanSpeed|FanMode|AirPurifier)$/, () => ['Fan']],
  [/(Electricity|Energy|Power|Metering)$/, () => ['ElectricityMeter']],
  [/^(add|ikeaConfigure|quirk|reconfigure|handle|configure)/, () => ['DeviceSetup']],
  [/(Cluster|Base|Setup|Endpoints)$/, () => ['DeviceSetup']],
];

/** True unless the option is absent or explicitly false. */
function enabled(option: unknown): boolean {
  return option !== undefined && option !== false && option !== null;
}

/** Light building blocks: optional color temperature and color come from the arguments. */
function light(call: ExtendCall): string[] {
  const opts = (call.args[0] ?? {}) as Record<string, unknown>;
  const caps = ['Light'];
  if (enabled(opts.colorTemp)) caps.push('ColorTemperature');
  if (enabled(opts.color)) caps.push('Color');
  return caps;
}

/** Base capabilities (names of EClasses in zigbee.ecore) for one building block call. */
export function capabilitiesOf(call: ExtendCall): string[] {
  const fn = call.fn;
  if (fn === 'light') return light(call);
  if (ATTRIBUTE_BLOCKS.has(fn)) return ['ZclAttribute'];
  if (EXACT[fn]) return EXACT[fn];
  for (const [pattern, map] of RULES) if (pattern.test(fn)) return map(call);
  return ['UnmappedCapability'];
}
