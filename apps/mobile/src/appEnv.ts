/** Set at build time from eas.json. Release builds talk only to https; login is the web email code. */
export const APP_ENV: string = process.env.EXPO_PUBLIC_APP_ENV || "development";
export const FIXED_BASE: string = (process.env.EXPO_PUBLIC_OLO_API_BASE || "").replace(/\/$/, "");
export const IS_RELEASE = APP_ENV === "production" || APP_ENV === "preview";
