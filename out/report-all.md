# Catalog report: all

Source: zigbee-herdsman-converters 26.125.0, 400 vendor file(s).

| | Count |
|---|---|
| Device classes | 4617 |
| from building blocks (extend) | 3896 (84.4 %) |
| fully mapped (no unmapped building block) | 3249 (70.4 %) |
| legacy converters only | 721 (15.6 %) |
| Capability classes (distinct calls) | 3787 |
| of which single ZCL attributes (numeric, binary, enumLookup, text) | 1450 |
| Generated EEnums | 230 |
| Attributes renamed to resolve name conflicts | 29 |
| Device classes with attribute name conflicts | 0 |
| Calls with non-literal arguments | 997 |
| Unmapped building block functions | 475 |

## Unmapped building blocks

Number of distinct calls per function. Add them to src/capability-map.ts.

- `simplifyThermostat.enum`: 12
- `slacky_diy.localActionExtend`: 10
- `sonoff.withConditionalExpose`: 10
- `simplifyThermostat.switch`: 8
- `heiwa.withNumericValidation`: 7
- `simplifyThermostat.number`: 6
- `modernExtend.iasWarning`: 5
- `inovelli.parameters`: 5
- `onokomExtend.verticalVanes`: 5
- `tuya.electricityMeasurementPoll`: 4
- `modernExtend.customLocalTemperatureCalibrationRange`: 4
- `onokomExtend.horizontalVanes`: 4
- `sdevicesExtend.deviceCustomDiagnostic`: 4
- `schneiderElectricExtend.visaKeyEventNotification`: 4
- `tuya.tuyaWeatherForecast`: 4
- `ubisys.pollCurrentSummDelivered`: 4
- `yale.lockExtend`: 4
- `modernExtend.ignoreClusterReport`: 3
- `heimanExtend.sirenForAutomationOnly`: 3
- `lumi.lumiReadPositionOnReport`: 3
- `lytkoExtend.lytkoTargetFirst`: 3
- `nodonModernExtend.wiredInputBind`: 3
- `onokomExtend.fanSpeed`: 3
- `sonoffExtend.inchingControlSet`: 3
- `sonoffExtend.detachRelayModeControl`: 3
- `sonoffExtend.irrigationPlanSettingsAndReport`: 3
- `sonoffExtend.irrigationScheduleStatus`: 3
- `sonoffExtend.readSWVZFRecord`: 3
- `streda.rockerButtons`: 3
- `modernExtend.lock`: 3
- `bosch.batteryWithPercentageAndLowStatus`: 2
- `bosch.boostHeating`: 2
- `bosch.switchType`: 2
- `bosch.switchMode`: 2
- `modernExtend.iasGetPanelStatusResponse`: 2
- `custom_devices_diy.mdGateGatePulse`: 2
- `ewelink.ewelinkMotorSpeed`: 2
- `heimanExtend.sensitivity`: 2
- `modernExtend.forceDeviceType`: 2
- `inovelli.fan`: 2
- `linxura.linxuraButton`: 2
- `lumi.lumiElectricityMeter`: 2
- `modernExtend.customTimeResponse`: 2
- `lumi.lumiKnobRotation`: 2
- `lytkoExtend.occupiedSetback`: 2
- `lytkoExtend.remoteSensing`: 2
- `lytkoExtend.lytkoSensor`: 2
- `onokomExtend.vanesSwing`: 2
- `onokomExtend.currentFanRpm`: 2
- `onokomExtend.targetFanRpm`: 2
- `pushokExtend.valveStatus`: 2
- `salusExtend.it600Sync`: 2
- `schneiderElectricExtend.visaIndicatorMode`: 2
- `schneiderElectricExtend.visaWiserCurtain`: 2
- `schneiderElectricExtend.visaConfigMotorType`: 2
- `schneiderElectricExtend.visaConfigCurtainStatus`: 2
- `modernExtend.pollControl`: 2
- `sonoffExtend.remoteTemperatureSource`: 2
- `sonoffExtend.tpWgzbaTimePeriod`: 2
- `sonoffExtend.overloadProtection`: 2
- `sonoffExtend.externalSwitchTriggerMode`: 2
- `sonoffExtend.valveAbnormalState`: 2
- `sonoffExtend.manualDefaultSettings`: 2
- `sonoffExtend.irrigationPlanRemove`: 2
- `sonoffExtend.faultCodeMiniZb1gsp`: 2
- `sonoffExtend.localFastSceneConfiguration`: 2
- `streda.indicatorLeds`: 2
- `stuckatprototype.whenClusterPresent`: 2
- `modernExtend.iasArmCommandDefaultResponse`: 1
- `$expr:...(0, nodon_1.nodonPilotWire)(true)`: 1
- `adurosmart.dimmerRemote`: 1
- `$expr:...dimmableLight()`: 1
- `adurosmart.dimmerLoadControlMode`: 1
- `adurosmart.dimmerSwitchMode`: 1
- `adurosmart.dimmerInvertSwitch`: 1
- `adurosmart.dimmerSceneActivation`: 1
- `adurosmart.dimmerS1DoubleClickScene`: 1
- `adurosmart.dimmerS2DoubleClickScene`: 1
- `adurosmart.dimmerMinBrightnessLevel`: 1
- `adurosmart.dimmerMaxBrightnessLevel`: 1
- `adurosmart.dimmerManualDimmingStepSize`: 1
- `adurosmart.dimmerManualDimmingTime`: 1
- `adurosmart.sceneRemote`: 1
- `aristonExtend.ignoreRunningMode`: 1
- `bosch.alarmControl`: 1
- `bosch.iasZoneStatus`: 1
- `bosch.solarPanelVoltage`: 1
- `bosch.changedSensitivityLevel`: 1
- `bosch.waterAndTamperAlarm`: 1
- `bosch.muteAlarmControl`: 1
- `bosch.testMode`: 1
- `bosch.enforceDefaultSensitivityLevel`: 1
- `bosch.smokeAlarmAndButtonPushes`: 1
- `bosch.valveAdaptation`: 1
- `bosch.errorState`: 1
- `bosch.raWeeklySchedule`: 1
- `bosch.relayState`: 1
- `boschExtend.twinguard`: 1
- `bosch.changedCheckinInterval`: 1
- `bosch.tamperAndOccupancyAlarm`: 1
- `bosch.sensitivityLevel`: 1
- `bosch.autoOff`: 1
- `bosch.resetEnergyMeters`: 1
- `bosch.energySavingMode`: 1
- `bosch.reportContactState`: 1
- `bosch.breakFunctionality`: 1
- `bosch.vibrationDetection`: 1
- `bosch.brightnessRange`: 1
- `bosch.rzDeviceModes`: 1
- `bosch.pulseLength`: 1
- `bosch.slzExtends`: 1
- `tuya.tuyaMagicPacket`: 1
- `$expr:...sceneAction()`: 1
- `$expr:{
                exposes: [e.squawk()],
                toZigbee: [tz.squawk],
                isModernExtend: true,
            }`: 1
- `custom_devices_diy.mdGateGatePosition`: 1
- `$expr:...AIRWICK_DAYS.flatMap((day, index) => airwickProgramDay(day, index + 1))`: 1
- `custom_devices_diy.airwickResetCounter`: 1
- `custom_devices_diy.airwickClockSync`: 1
- `$expr:genOnOffSwitchCfgSwitchTypeWritable`: 1
- `modernExtend.gasMeter`: 1
- `danfossExtend.absMaxHeatSetpointLimit`: 1
- `danfossExtend.keypadLockout`: 1
- `danfossExtend.danfossMountedModeActive`: 1
- `danfossExtend.danfossMountedModeControl`: 1
- `danfossExtend.danfossThermostatOrientation`: 1
- `danfossExtend.danfossViewingDirection`: 1
- `danfossExtend.danfossHeatAvailable`: 1
- `danfossExtend.danfossHeatRequired`: 1
- `danfossExtend.setpointChangeSource`: 1
- `danfossExtend.danfossExternalMeasuredRoomSensor`: 1
- `danfossExtend.danfossRadiatorCovered`: 1
- `danfossExtend.danfossWindowOpenFeatureEnable`: 1
- `danfossExtend.danfossWindowOpenInternal`: 1
- `danfossExtend.danfossWindowOpenExternal`: 1
- `danfossExtend.danfossDayOfWeek`: 1
- `danfossExtend.danfossTriggerTime2`: 1
- `danfossExtend.danfossAlgorithmScaleFactor`: 1
- `danfossExtend.danfossLoadBalancingEnable`: 1
- `danfossExtend.danfossLoadRoomMean`: 1
- `danfossExtend.danfossLoadEstimate`: 1
- `danfossExtend.danfossPreheatStatus`: 1
- `danfossExtend.danfossPreheatTime`: 1
- `danfossExtend.danfossAdaptionRunStatus`: 1
- `danfossExtend.danfossAdaptionRunSettings`: 1
- `danfossExtend.danfossAdaptionRunControl`: 1
- `danfossExtend.danfossRegulationSetpointOffset`: 1
- `danfossExtend.danfossTimeSyncOnAnnounce`: 1
- `develco.readGenBasicPrimaryVersions`: 1
- `develco.faultStatus`: 1
- `develco.batteryLowAA`: 1
- `develco.airQuality`: 1
- `$expr:...["l1", "l2", "l3", "l4"].map((ep, i) => m.binary({
                name: "input",
                cluster: "genBinaryInput",
                attribute: "presentValue",
                description: `State of input ${i + 1}`,
                access: "STATE_GET",
                endpointName: ep,
                valueOn: ["ON", 1],
                valueOff: ["OFF", 0],
                reporting: {
                    min: 0,
                    max: "1_HOUR",
                    change: null,
                },
            }))`: 1
- `develco.customPulseTrigger`: 1
- `develco.acConnected`: 1
- `develco.ledControl`: 1
- `develco.zoneStatusInterval`: 1
- `ensystec.elpcResetAlarm`: 1
- `ensystec.elpcForceOpen`: 1
- `ensystec.elpcCurrentSummDelivered`: 1
- `modernExtend.skipDefaultResponse`: 1
- `ewelinkExtend.countdown`: 1
- `ewelinkExtend.sirenAlarm`: 1
- `ewelink.ewelinkMotorReverse`: 1
- `ewelink.ewelinkMotorMode`: 1
- `ewelink.ewelinkMotorClbByPosition`: 1
- `ewelink.ewelinkReportMotorInfo`: 1
- `futurehomeExtend.forceUnlock`: 1
- `futurehomeExtend.sessionEnergyDuration`: 1
- `futurehomeExtend.chargerSessionTimings`: 1
- `$expr:gewissShutterConfigure`: 1
- `gledopto.gledoptoConfigureReadModelID`: 1
- `$expr:...haloCommonExtend`: 1
- `halo_smart_labs.haloWeather`: 1
- `heimanExtend.heimanClusterLegacyIlluminanceExtend`: 1
- `$expr:{
                exposes: [
                    e
                        .numeric("max_duration", ea.ALL)
                        .withUnit("s")
                        .withValueMin(0)
                        .withValueMax(65534)
                        .withDescription("Max duration of Siren")
                        .withCategory("config"),
                    e
                        .warning()
                        .removeFeature("level")
                        .removeFeature("strobe_level")
                        .removeFeature("mode")
                        .withFeature(e.enum("mode", ea.SET, ["stop", "emergency"]).withDescription("Mode of the warning (sound effect)")),
                ],
                fromZigbee: m.iasWarning({ maxDuration: true }).fromZigbee,
                toZigbee: m.iasWarning({ maxDuration: true }).toZigbee,
                isModernExtend: true,
            }`: 1
- `heimanExtend.heimanClusterSpecial`: 1
- `heimanExtend.heimanClusterSensorTestTrigger`: 1
- `heimanExtend.heimanClusterSensorActiveTrigger`: 1
- `heimanExtend.heimanClusterSensorWifiExposure`: 1
- `modernExtend.writeTimeDaily`: 1
- `heimanExtend.heimanClusterRadar`: 1
- `heimanExtend.heimanClusterRadarActiveIndicatorExtend`: 1
- `heimanExtend.heimanClusterRadarSubRegionEnableExtend`: 1
- `heimanExtend.heimanClusterRadarSenseExtend`: 1
- `heimanExtend.heimanClusterRadarCellMountedTableExtend`: 1
- `heimanExtend.heimanClusterRadarWallMountedTableExtend`: 1
- `heimanExtend.heimanClusterRadarSubRegionIsolationTableExtend`: 1
- `heimanExtend.heimanClusterRadarSensitivityExtend`: 1
- `heimanExtend.radarDelayTime`: 1
- `heimanExtend.heimanClusterSensorFaultState`: 1
- `heimanExtend.heimanClusterDeviceMuteState`: 1
- `heimanExtend.iasZoneInitiateTestMode`: 1
- `heimanExtend.heimanClusterSensorMutable`: 1
- `heimanExtend.heimanClusterSensorInterconnectable`: 1
- `heimanExtend.smokeConcentrationLevel`: 1
- `heimanExtend.smokeConcentationUnit`: 1
- `heimanExtend.smokeChamberContaminationLevel`: 1
- `heimanExtend.linkAvailable`: 1
- `heimanExtend.temperatureOffset`: 1
- `heimanExtend.reportedPackages`: 1
- `heimanExtend.rejoinedCount`: 1
- `heimanExtend.rebootedCount`: 1
- `heimanExtend.shieldingSensorDetection`: 1
- `heimanExtend.humidityOffset`: 1
- `heiman.heimanRawData`: 1
- `heimanExtend.iasWarningDeviceMute`: 1
- `$expr:{
                exposes: [
                    e
                        .numeric("max_duration", ea.ALL)
                        .withUnit("s")
                        .withValueMin(0)
                        .withValueMax(1800)
                        .withDescription("Max duration of Siren")
                        .withCategory("config"),
                    e
                        .warning()
                        .removeFeature("strobe_level")
                        .removeFeature("mode")
                        .withFeature(e.enum("mode", ea.SET, ["stop", "burglar", "fire", "emergency"]).withDescription("Mode of the warning(sound effect)")),
                ],
                fromZigbee: m.iasWarning({ maxDuration: true }).fromZigbee,
                toZigbee: m.iasWarning({ maxDuration: true }).toZigbee,
                isModernExtend: true,
            }`: 1
- `heimanExtend.heimanClusterDeviceFaultState`: 1
- `heimanExtend.dewPoint`: 1
- `heimanExtend.vpd`: 1
- `heimanExtend.thi`: 1
- `heimanExtend.heatIndex`: 1
- `heimanExtend.lightEffect`: 1
- `heimanExtend.lightSpeed`: 1
- `heimanExtend.lightIntensity`: 1
- `heimanExtend.lightPalette`: 1
- `heimanExtend.lightOptions`: 1
- `heimanExtend.lightEffectCount`: 1
- `heimanExtend.lightPixelCount`: 1
- `heimanExtend.soundVolume`: 1
- `heimanExtend.language`: 1
- `heimanExtend.room`: 1
- `heimanExtend.floor`: 1
- `heimanExtend.voice`: 1
- `heiwa.zoneDemandIcon`: 1
- `heiwa.refreshControl`: 1
- `heiwa.initialRead`: 1
- `sunricher.minimumPWM`: 1
- `sunricher.externalSwitchType`: 1
- `imou.imouAlarmButton`: 1
- `inovelli.ledEffects`: 1
- `inovelli.buttonTaps`: 1
- `inovelli.energyReset`: 1
- `inovelli.mmWave`: 1
- `$expr:silenceDivisorReporting`: 1
- `lidl.hg06467`: 1
- `lifecontrol.electricityMeterPoll`: 1
- `lifecontrol.airQuality`: 1
- `local.readAttributesOnStartup`: 1
- `lsModernExtend.groupIdExpose`: 1
- `lumi.lumiZigbeeOTA`: 1
- `lumi.lumiBathroomHeaterT1`: 1
- `lumi.lumiP1DetectionDistance`: 1
- `lumi.lumiPreventReset`: 1
- `lumi.lumiRGBEffectSegments`: 1
- `lumi.lumiRGBEffectColors`: 1
- `lumi.lumiSegmentColors`: 1
- `lumi.fp1eSpatialLearning`: 1
- `lumi.fp1eRestartDevice`: 1
- `lumi.lumiSetEventMode`: 1
- `lumi.lumiVibration`: 1
- `lumi.lumiOutageCountRestoreBindReporting`: 1
- `lumi.lumiCommandMode`: 1
- `lumi.lumiSlider`: 1
- `lumi.lumiT1MEffect`: 1
- `lumi.lumiPreventLeave`: 1
- `lumi.lumiExternalSensor`: 1
- `lumi.w600Heartbeat`: 1
- `lumi.w600ExternalTempSensor`: 1
- `lumi.w600Schedule`: 1
- `lumi.w600PresetTemperatureTable`: 1
- `lumi.w600WeeklySchedule`: 1
- `lumi.w600ValvePosition`: 1
- `lumi.w500NtcSensor`: 1
- `lumi.fp300BatteryPoll`: 1
- `lumi.fp300TrackDistance`: 1
- `lumi.fp300DetectionRange`: 1
- `lumi.lumiLedDisabledNightTime`: 1
- `lumi.fp310DetectionRange`: 1
- `lytkoExtend.lytkoHvacUserInterfaceCfg`: 1
- `lytkoExtend.brightnessActive`: 1
- `lytkoExtend.brightnessStandby`: 1
- `miboxer.miboxerFut089zControls`: 1
- `tuya.tuyaLedIndicator`: 1
- `namron.edgeReadOnStartup`: 1
- `$expr:{
                configure: [
                    async (device, coordinatorEndpoint) => {
                        const endpoint = device.getEndpoint(1);
                        await reporting.bind(endpoint, coordinatorEndpoint, ["genBasic", "genOta", "genOnOff", "genLevelCtrl"]);
                        await safeReadEdge(endpoint, "genBasic", ["swBuildId", "dateCode"]);
                    },
                ],
                isModernExtend: true,
            }`: 1
- `$expr:{ fromZigbee: [fzSimplifyThermostat], isModernExtend: true }`: 1
- `$expr:{
                configure: [
                    async (device) => {
                        await reporting.readEletricalMeasurementMultiplierDivisors(device.getEndpoint(1));
                        await reporting.readMeteringMultiplierDivisor(device.getEndpoint(1));
                    },
                ],
                isModernExtend: true,
            }`: 1
- `$expr:{
                isModernExtend: true,
                configure: [
                    async (device) => {
                        await device.getEndpoint(1).read("ssIasZone", ["zoneStatus"]);
                    },
                ],
            }`: 1
- `nodonModernExtend.calibrationVerticalRunTimeUp`: 1
- `nodonModernExtend.calibrationVerticalRunTimeDowm`: 1
- `nodonModernExtend.calibrationRotationRunTimeUp`: 1
- `nodonModernExtend.calibrationRotationRunTimeDown`: 1
- `nodonModernExtend.switchTypeWindowCovering`: 1
- `nodonModernExtend.impulseMode`: 1
- `nodonModernExtend.trvMode`: 1
- `nodonModernExtend.valvePosition`: 1
- `onokomExtend.acConnected`: 1
- `onokomExtend.systemMode`: 1
- `onokomExtend.mode`: 1
- `onokomExtend.allowExternalTemperatureSensor`: 1
- `onokomExtend.externalTemperatureSensorValidityPeriod`: 1
- `onokomExtend.statusLed`: 1
- `onokomExtend.quietMode`: 1
- `onokomExtend.turboMode`: 1
- `onokomExtend.sleepMode`: 1
- `onokomExtend.ionization`: 1
- `onokomExtend.selfCleaning`: 1
- `onokomExtend.moldProtection`: 1
- `onokomExtend.compressorPowerLimit`: 1
- `onokomExtend.ecoMode`: 1
- `onokomExtend.screenLowBright`: 1
- `onokomExtend.disableScreenWhenPowerOff`: 1
- `onokomExtend.beeper`: 1
- `onokomExtend.smartSleepMode`: 1
- `onokomExtend.smartEye`: 1
- `onokomExtend.heating8Deg`: 1
- `onokomExtend.gentleWind`: 1
- `orvibo.clusterManuSpecificOrviboPowerOnBehavior`: 1
- `orvibo.orviboSwitchPowerOnBehavior`: 1
- `orvibo.clusterManuSpecifcOrviboSwitchRewiring`: 1
- `orvibo.orviboSwitchRewiring`: 1
- `$expr:...owonExtend.reportSchedule()`: 1
- `philips.contact`: 1
- `plugwiseExtend.applicationFaultCodeStatus`: 1
- `plugwiseExtend.oemFaultCode`: 1
- `plugwiseExtend.productVariant`: 1
- `plugwiseExtend.externalHeatDemand`: 1
- `plugwiseExtend.externalHeatDemandTimeout`: 1
- `plugwiseExtend.maxDhwSetpoint`: 1
- `plugwiseExtend.maxBoilerSetpoint`: 1
- `plugwiseExtend.batteryType`: 1
- `mLocal.pollBatteryVoltage`: 1
- `pushokExtend.stallTime`: 1
- `pushokExtend.pulseCounter`: 1
- `pushokExtend.mp3Play`: 1
- `rti_tek.sth1zDerivedEnvironment`: 1
- `rti_tek.sth2zComfortSettings`: 1
- `rti_tek.sthzbProductName`: 1
- `rti_tek.sth1zTemperatureUnit`: 1
- `rti_tek.sth1zCalibrationSettings`: 1
- `rti_tek.sth1zAlarmSettings`: 1
- `rti_tek.sth1zDiagnostics`: 1
- `sber.tuyaMagicPacket`: 1
- `sber.tuyaOnOffActionLegacy`: 1
- `sdevicesExtend.ledIndicatorSettings`: 1
- `sdevicesExtend.onOffRelayDecouple`: 1
- `sdevicesExtend.childLock`: 1
- `sdevicesExtend.deviceInfo`: 1
- `sdevicesExtend.neutralPresence`: 1
- `sdevicesExtend.powerProfile`: 1
- `sdevicesExtend.ledIndicationType`: 1
- `sdevicesExtend.emergencyShutoffRecovery`: 1
- `sdevicesExtend.upperVoltageThreshold`: 1
- `sdevicesExtend.lowerVoltageThreshold`: 1
- `sdevicesExtend.upperCurrentThreshold`: 1
- `sdevicesExtend.temperatureThreshold`: 1
- `sdevicesExtend.thermostatWeeklySchedule`: 1
- `sdevicesExtend.thermostatSensorType`: 1
- `sdevicesExtend.rtcStatus`: 1
- `$expr:(() => {
                const extend = m.numeric({
                    name: "tilt_duration",
                    cluster: "closuresWindowCovering",
                    attribute: "tiltOpenCloseAndStepTime",
                    unit: "s",
                    valueMin: 0,
                    valueMax: 30,
                    valueStep: 0.01,
                    scale: 100,
                    description: "Duration in seconds for shutter tilt movement (0.01s precision) (Default: 1)",
                    zigbeeCommandOptions: { manufacturerCode: zigbee_herdsman_1.Zcl.ManufacturerCode.SCHNEIDER_ELECTRIC },
                });
                const original_exposes = extend.exposes;
                extend.exposes = [
                    (device, options) => {
                        return options.no_tilt === true ? [] : original_exposes.flatMap((e) => (typeof e === "function" ? e(device, options) : e));
                    },
                ];
                return extend;
            })()`: 1
- `modernExtend.lightingBallast`: 1
- `schneiderElectricExtend.dimmingMode`: 1
- `schneiderElectricExtend.pilotMode`: 1
- `schneiderElectricExtend.occupancyConfiguration`: 1
- `schneiderElectricExtend.fixedLoadDemand`: 1
- `schneiderElectricExtend.displayBrightnessActive`: 1
- `schneiderElectricExtend.displayBrightnessInactive`: 1
- `schneiderElectricExtend.displayActiveTimeout`: 1
- `schneiderElectricExtend.localTemperatureSourceSelect`: 1
- `schneiderElectricExtend.controlType`: 1
- `schneiderElectricExtend.controlStatus`: 1
- `schneiderElectricExtend.thermostatApplication`: 1
- `schneiderElectricExtend.heatingEmitter`: 1
- `schneiderElectricExtend.heatingOutputMode`: 1
- `schneiderElectricExtend.sensorCorrection`: 1
- `schneiderElectricExtend.temperatureSensorType`: 1
- `schneiderElectricExtend.heatingFuel`: 1
- `schneiderElectricExtend.heatTransferMedium`: 1
- `schneiderElectricExtend.openWindowDetectionStatus`: 1
- `schneiderElectricExtend.visaConfigIndicatorLuminanceLevel`: 1
- `schneiderElectricExtend.visaConfigIndicatorColor`: 1
- `$expr:...shellyModernExtend.shellyCustomClusters()`: 1
- `shellyModernExtend.shellyWindowCovering`: 1
- `$expr:...shellyModernExtend.shellyLightLevel()`: 1
- `modernExtend.thermostatUi`: 1
- `slacky_diy.waterPreset`: 1
- `electricityMeterExtend.elMeter`: 1
- `air_extend.led_brightness`: 1
- `air_extend.features_sensors`: 1
- `energyResetExtend.energyReset`: 1
- `$expr:{
                exposes: [e.light_color_options()],
                fromZigbee: [],
                toZigbee: [],
                isModernExtend: true,
            }`: 1
- `sunricher.motorControl`: 1
- `$expr:glydeaWindowCovering`: 1
- `sonoffExtend.weeklySchedule`: 1
- `sonoffExtend.trvzbtFaultCode`: 1
- `sonoffExtend.trvzbtTemporaryMode`: 1
- `sonoffExtend.trvzbtWeeklySchedule`: 1
- `sonoffExtend.trvzbtReadScheduleOnConfigure`: 1
- `sonoffExtend.trvzbtRemoteTemperatureLinkage`: 1
- `sonoffExtend.trvzbtHvacNotification`: 1
- `sonoffExtend.motorTravelCalibrationStatus`: 1
- `sonoffExtend.trvzbtBluetoothPairing`: 1
- `sonoffExtend.trvzbtTemperatureControlHistory`: 1
- `sonoffExtend.tpWgzbaHvacNotification`: 1
- `sonoffExtend.tpWgzbaWeeklySchedule`: 1
- `sonoffExtend.tpWgzbaReadScheduleOnConfigure`: 1
- `sonoffExtend.tpWgzbaTemporaryMode`: 1
- `sonoffExtend.tpWgzbaTemperatureHysteresis`: 1
- `sonoffExtend.tpWgzbaRelayOutput`: 1
- `sonoffExtend.tpWgzbaTemperatureControlHistory`: 1
- `sonoffExtend.tpWgzbaFactoryReset`: 1
- `sonoffExtend.cyclicTimedIrrigation`: 1
- `sonoffExtend.cyclicQuantitativeIrrigation`: 1
- `sonoffExtend.programmableStepperSequence`: 1
- `sonoffExtend.swvznGenTimeCompatResponse`: 1
- `sonoffExtend.waterFlowUnit`: 1
- `sonoffExtend.rainDelay`: 1
- `sonoffExtend.rainDelayEndDatetime`: 1
- `sonoffExtend.seasonalWateringAdjustment`: 1
- `sonoffExtend.valveAlarmSettings`: 1
- `sonoffExtend.irrigationPlanRemovedReport`: 1
- `sonoffExtend.temperatureHumidityCalculatedValues`: 1
- `sonoffExtend.clearConsumptionHistory`: 1
- `sonoffExtend.occupancyZoneEnable`: 1
- `sonoffExtend.spatialLearning`: 1
- `sonoffExtend.detachRelayActionEvent`: 1
- `$expr:{
                onEvent: [
                    async (event) => {
                        // Attempt to read the current alarm status on gateway startup, device rejoin and device announce.
                        if (event.type !== "start" &&
                            event.type !== "deviceJoined" &&
                            event.type !== "deviceAnnounce" &&
                            event.type !== "deviceInterview") {
                            return;
                        }
                        // alarmStatus (0x202e) only exists from firmware 1.1.9; unknown firmware counts as unsupported.
                        if (!featureGates.snzb09p_support_alarm_status(event.data.device)) {
                            return;
                        }
                        const endpoint = event.data.device.getEndpoint(1);
                        try {
                            await endpoint.read("customClusterEwelink", ["alarmStatus"], manufacturerOptions);
                        }
                        catch (error) {
                            // Battery-powered device may be sleeping; swallow the error to avoid crashing the event chain,
                            // but log it so a failed sync is traceable. The next device event will retry naturally.
                            logger_1.logger.warning(`Failed to read alarmStatus of '${event.data.device.ieeeAddr}' on '${event.type}' (${error})`, NS);
                        }
                    },
                ],
                isModernExtend: true,
            }`: 1
- `sonoffExtend.powerSupplyModeWithChangeBatteryState`: 1
- `sonoffExtend.batteryWithPowerSupplyMode`: 1
- `sonoff.withConditionalEnumValues`: 1
- `sonoffExtend.faultCodeMiniZb1gs`: 1
- `sonoffExtend.remoteSensorData`: 1
- `sonoffExtend.getCurrentWeatherInfo02UL`: 1
- `sonoffExtend.readConsumptionRecord`: 1
- `sunricher.SRZG2856Pro`: 1
- `sunricher.thermostatPreset`: 1
- `sunricher.thermostatCurrentHeatingSetpoint`: 1
- `sunricher.thermostatWeeklySchedule`: 1
- `sunricher.thermostatChildLock`: 1
- `sunricher.SRZG9002K16Pro`: 1
- `sunricher.SRZG2836D5Pro`: 1
- `sunricher.SRZG9002KR12Pro`: 1
- `sunricherModernExtend.zg2858A`: 1
- `sunricher.sunricherDaliController`: 1
- `$expr:...customWiredLines(["wire_1", "wire_2", "wire_3", "wire_4"])`: 1
- `$expr:...customLeakSensor(["both_zones", "zone_1", "zone_2", "wire_1", "wire_2", "wire_3", "wire_4"])`: 1
- `terncyExtend.contact`: 1
- `third_reality.thirdRealitySoilMoisture`: 1
- `third_reality.conditionalPressure`: 1
- `$expr:ts130fCoverSwitchType`: 1
- `$expr:{
                exposes: [
                    e.binary("light", ea.STATE_SET, "ON", "OFF").withDescription("Turn the light of the alarm ON/OFF"),
                    e.enum("volume", ea.STATE_SET, ["mute", "low", "medium", "high"]).withDescription("Volume of the alarm"),
                ],
                toZigbee: [tzLocal.TS0224],
                isModernExtend: true,
            }`: 1
- `$expr:{
                // Device stops reporting unless polled, https://github.com/Koenkk/zigbee2mqtt/issues/30506
                onEvent: [
                    (event) => {
                        if (event.type === "stop") {
                            clearInterval(globalStore.getValue(event.data.ieeeAddr, "query_interval"));
                            globalStore.clearValue(event.data.ieeeAddr, "query_interval");
                        }
                        else if (event.type === "start") {
                            setupSpm01v25Polling(event.data.device, Number(event.data.state.data_report_duration) || 10);
                        }
                    },
                ],
                isModernExtend: true,
            }`: 1
- `tuya.dpTHZBSettings`: 1
- `$expr:...convLocal.sceneCubeAction()`: 1
- `ubisys.vacationMode`: 1
- `mLocal.ledColorControl`: 1
- `mLocal.vibrationIntensityControl`: 1
- `mLocal.timePeriodControl`: 1
- `mLocal.ledIntensityControl`: 1
- `mLocal.ledBrightnessLevelsControl`: 1
- `wirenboard.sprutIrBlaster`: 1
- `yandex.reinterview`: 1
- `$expr:...YokisSubSystemExtend`: 1
- `$expr:...yokisLightControlExtend`: 1
- `$expr:...YokisDeviceExtend`: 1
- `$expr:...YokisInputExtend`: 1
- `$expr:...YokisEntryExtend`: 1
- `$expr:...YokisDimmerExtend`: 1
- `$expr:...YokisWindowCoveringExtend`: 1
- `$expr:...YokisTemperatureMeasurementExtend`: 1
- `$expr:...YokisPilotWireExtend`: 1
- `$expr:{
                ...m.deviceAddCustomCluster("manuSpecificZemismartScreen", {
                    name: "manuSpecificZemismartScreen",
                    ID: 0xe000,
                    attributes: {},
                    commands: {},
                    commandsResponse: {
                        unknownD0: { name: "unknownD0", ID: 0xd0, parameters: [] },
                        unknownD2: { name: "unknownD2", ID: 0xd2, parameters: [] },
                    },
                }),
                fromZigbee: [
                    {
                        cluster: "manuSpecificZemismartScreen",
                        type: ["commandUnknownD0", "commandUnknownD2"],
                        convert: () => undefined,
                    },
                ],
            }`: 1
- `$expr:extend.enableDisplay`: 1
- `$expr:extend.temperatureDisplayMode`: 1
- `$expr:extend.comfortSmiley`: 1
- `$expr:extend.comfortTemperatureMin`: 1
- `$expr:extend.comfortTemperatureMax`: 1
- `$expr:extend.comfortHumidityMin`: 1
- `$expr:extend.comfortHumidityMax`: 1
- `$expr:extend.temperatureCalibration`: 1
- `$expr:extend.humidityCalibration`: 1
- `$expr:extend.measurementInterval`: 1
- `$expr:...zg204zvMotion`: 1
- `$expr:...zg204zsMotion`: 1

## Attribute name conflicts

Device classes that inherit two attributes with the same name, e.g. once per endpoint.

None.
