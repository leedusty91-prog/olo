// Layered on app.json. production/preview drop cleartext HTTP. development keeps LAN http.
module.exports = ({ config }) => {
  const env = process.env.APP_ENV || "development";
  const prod = env === "production" || env === "preview";
  const ios = { ...config.ios, infoPlist: { ...(config.ios && config.ios.infoPlist) } };
  if (prod) {
    delete ios.infoPlist.NSAppTransportSecurity;
    delete ios.infoPlist.NSLocalNetworkUsageDescription;
  }
  const base = process.env.EXPO_PUBLIC_OLO_API_BASE || "";
  if (prod && !/^https:\/\//.test(base)) {
    throw new Error("APP_ENV=" + env + " needs EXPO_PUBLIC_OLO_API_BASE=https://...");
  }
  return {
    ...config,
    ios,
    android: { ...config.android, usesCleartextTraffic: !prod },
    extra: { ...(config.extra || {}), appEnv: env },
  };
};
