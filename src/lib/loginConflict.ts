import { checked } from "./api";
import { forceLogoutFromLoginPage, readForceLoginRole } from "../services/auth";

function conflictMessage(payload: any): string {
  return [payload?.data, payload?.message].find((value) => typeof value === "string" && value) ?? "You are already logged in on another device.";
}

export function isAlreadyLoggedInPayload(payload: any): boolean {
  return Number(payload?.statusCode) === 403 && conflictMessage(payload).toLowerCase().includes("already logged in");
}

export async function resolveLoginConflict<T extends { loginResponse: any }>(
  attemptLogin: () => Promise<T>,
  payload: Parameters<typeof readForceLoginRole>[0],
  confirm: () => Promise<boolean>,
): Promise<T | null> {
  const initial = await attemptLogin();
  if (!isAlreadyLoggedInPayload(initial.loginResponse)) {
    checked(initial.loginResponse);
    return initial;
  }

  const role = checked(await readForceLoginRole(payload));
  const flag = role?.message?.force_login ?? role?.data?.force_login;
  // The admin/web convention is 0 = enabled. Missing permissions deny takeover.
  if (String(flag) !== "0") {
    throw new Error(`${conflictMessage(initial.loginResponse)} You cannot sign in here because force logout is disabled for your account. Sign out of your existing session or contact your administrator.`);
  }
  if (!(await confirm())) return null;

  const logout = checked(await forceLogoutFromLoginPage({ ...payload, full_logout: true }));
  if (Number(logout?.statusCode) !== 200) throw new Error("Force logout failed. Please try again.");
  const retried = await attemptLogin();
  checked(retried.loginResponse);
  return retried;
}
