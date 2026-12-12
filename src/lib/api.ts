import axios from "axios";

import { getBaseUrl } from "../config/env";

export const api = axios.create({
  baseURL: getBaseUrl(),
  timeout: 20000,
});

/** Nest endpoints may report application failures inside an HTTP 200 response. */
export function checked(payload: any) {
  if (Number(payload?.statusCode) >= 400) {
    throw new Error(typeof payload.message === "string" && payload.message ? payload.message : typeof payload.data === "string" ? payload.data : "The request could not be completed.");
  }
  return payload;
}
