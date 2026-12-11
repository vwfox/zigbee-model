// Generates reference ZCL frames with zigbee-herdsman. Runs inside the Zigbee2MQTT
// container (node /tmp/make-vectors.cjs > vectors.json); the result is test/vectors.json.
const Zcl = require('/app/node_modules/zigbee-herdsman/dist/zspec/zcl/index.js');
const G = Zcl.FrameType.GLOBAL, S = Zcl.FrameType.SPECIFIC;
const C2S = Zcl.Direction.CLIENT_TO_SERVER, S2C = Zcl.Direction.SERVER_TO_CLIENT;
const ikeaPlug = { manuSpecificIkeaSmartPlug: { name: 'manuSpecificIkeaSmartPlug', ID: 0xfc85, manufacturerCode: 4476,
  attributes: { childLock: { name: 'childLock', ID: 0, type: Zcl.DataType.BOOLEAN, write: true } }, commands: {}, commandsResponse: {} } };
const cases = [
  ['on', S, C2S, true, undefined, 'on', 'genOnOff', {}],
  ['moveToLevelWithOnOff', S, C2S, false, undefined, 'moveToLevelWithOnOff', 'genLevelCtrl', { level: 254, transtime: 10 }],
  ['moveToLevelWithOnOff with options', S, C2S, false, undefined, 'moveToLevelWithOnOff', 'genLevelCtrl', { level: 1, transtime: 0, optionsMask: 1, optionsOverride: 1 }],
  ['moveToColorTemp', S, C2S, false, undefined, 'moveToColorTemp', 'lightingColorCtrl', { colortemp: 370, transtime: 5 }],
  ['moveToColor', S, C2S, false, undefined, 'moveToColor', 'lightingColorCtrl', { colorx: 20000, colory: 21000, transtime: 5 }],
  ['identify', S, C2S, false, undefined, 'identify', 'genIdentify', { identifytime: 3 }],
  ['read', G, C2S, false, undefined, 'read', 'genOnOff', [{ attrId: 0 }, { attrId: 0x4003 }]],
  ['readRsp uint8', G, S2C, true, undefined, 'readRsp', 'genLevelCtrl', [{ attrId: 0, status: 0, dataType: Zcl.DataType.UINT8, attrData: 200 }]],
  ['readRsp string and unsupported', G, S2C, true, undefined, 'readRsp', 'genBasic',
    [{ attrId: 5, status: 0, dataType: Zcl.DataType.CHAR_STR, attrData: 'TRADFRI bulb E14 WS globe 470lm' }, { attrId: 0x4000, status: 0x86 }]],
  ['report bool', G, S2C, true, undefined, 'report', 'genOnOff', [{ attrId: 0, dataType: Zcl.DataType.BOOLEAN, attrData: 1 }]],
  ['report int16', G, S2C, true, undefined, 'report', 'msTemperatureMeasurement', [{ attrId: 0, dataType: Zcl.DataType.INT16, attrData: -150 }]],
  ['report float', G, S2C, true, undefined, 'report', 'genAnalogInput', [{ attrId: 0x55, dataType: Zcl.DataType.SINGLE_PREC, attrData: 21.5 }]],
  ['report two attributes', G, S2C, true, undefined, 'report', 'lightingColorCtrl',
    [{ attrId: 3, dataType: Zcl.DataType.UINT16, attrData: 24939 }, { attrId: 4, dataType: Zcl.DataType.UINT16, attrData: 24701 }]],
  ['write', G, C2S, false, undefined, 'write', 'genOnOff', [{ attrId: 0x4001, dataType: Zcl.DataType.UINT16, attrData: 600 }]],
  ['write manufacturer specific', G, C2S, false, 4476, 'write', 'manuSpecificIkeaSmartPlug', [{ attrId: 0, dataType: Zcl.DataType.BOOLEAN, attrData: 1 }]],
  ['writeRsp', G, S2C, true, undefined, 'writeRsp', 'genOnOff', [{ status: 0 }]],
  ['configReport', G, C2S, false, undefined, 'configReport', 'genOnOff',
    [{ direction: 0, attrId: 0, dataType: Zcl.DataType.BOOLEAN, minRepIntval: 0, maxRepIntval: 3600 }]],
  ['configReport analog', G, C2S, false, undefined, 'configReport', 'genLevelCtrl',
    [{ direction: 0, attrId: 0, dataType: Zcl.DataType.UINT8, minRepIntval: 1, maxRepIntval: 3600, repChange: 1 }]],
  ['configReportRsp', G, S2C, true, undefined, 'configReportRsp', 'genOnOff', [{ status: 0 }]],
  ['defaultRsp', G, S2C, true, undefined, 'defaultRsp', 'genOnOff', { cmdId: 1, statusCode: 0 }],
  ['zone status change', S, S2C, true, undefined, 'statusChangeNotification', 'ssIasZone', { zonestatus: 1, extendedstatus: 0, zoneID: 0, delay: 0 }],
];
const out = [];
for (const [name, ft, dir, ddr, mfr, cmd, cluster, payload] of cases) {
  try {
    const frame = Zcl.Frame.create(ft, dir, ddr, mfr, 42, cmd, cluster, payload, ikeaPlug);
    const hex = frame.toBuffer().toString('hex');
    const parsed = Zcl.Frame.fromBuffer(frame.cluster.ID, Zcl.Header.fromBuffer(Buffer.from(hex, 'hex')), Buffer.from(hex, 'hex'), ikeaPlug);
    out.push({ name, frameType: ft === G ? 'global' : 'specific', direction: dir === C2S ? 'clientToServer' : 'serverToClient',
      disableDefaultResponse: ddr, manufacturerCode: mfr ?? null, sequence: 42, cluster, command: cmd, payload, hex, parsed: parsed.payload });
  } catch (e) { out.push({ name, error: String(e.message) }); }
}
process.stdout.write(JSON.stringify(out, null, 1));
