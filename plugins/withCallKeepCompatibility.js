const { withAndroidManifest, withGradleProperties } = require("@expo/config-plugins");

module.exports = function withCallKeepCompatibility(config) {
  config = withGradleProperties(config, (projectConfig) => {
    const existing = projectConfig.modResults.find(
      (property) => property.type === "property" && property.key === "newArchEnabled",
    );

    if (existing) {
      existing.value = "false";
    } else {
      projectConfig.modResults.push({
        type: "property",
        key: "newArchEnabled",
        value: "false",
      });
    }

    return projectConfig;
  });

  return withAndroidManifest(config, (manifestConfig) => {
    const application = manifestConfig.modResults.manifest.application?.[0];
    if (!application) {
      return manifestConfig;
    }

    application.service = application.service || [];
    const serviceName = "io.wazo.callkeep.VoiceConnectionService";
    const existingService = application.service.find(
      (service) => service.$?.["android:name"] === serviceName,
    );

    if (!existingService) {
      application.service.push({
        $: {
          "android:name": serviceName,
          "android:permission": "android.permission.BIND_TELECOM_CONNECTION_SERVICE",
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.telecom.ConnectionService" } }],
          },
        ],
      });
    }

    return manifestConfig;
  });
};
