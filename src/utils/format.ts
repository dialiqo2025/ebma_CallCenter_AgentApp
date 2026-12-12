export function stringifyMetric(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function extractErrorMessage(error: any) {
  if (typeof error?.response?.data?.message === "string") {
    return error.response.data.message;
  }
  if (Array.isArray(error?.response?.data?.message)) {
    return error.response.data.message.join(", ");
  }
  return error?.message ?? "Something went wrong.";
}

export function readNestedValue(input: any, path: string[]) {
  const value = path.reduce((acc, key) => acc?.[key], input);
  return stringifyMetric(value);
}
