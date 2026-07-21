/** Read fields from a form element into a plain object of string values. */
export function readFormValues(form: HTMLFormElement) {
  const data = new FormData(form);
  const values: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (typeof value === "string") values[key] = value;
  }
  return values;
}
