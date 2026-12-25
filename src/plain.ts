/** What the schema finds wrong, in plain words with what to write. The format's own messages stand as they are. */
import type { z } from "zod";

type Raw = z.core.$ZodRawIssue;

const KINDS: Record<string, string> = {
  string: "a text",
  number: "a number",
  int: "a whole number",
  boolean: "true or false",
  array: "a list, [ … ]",
  tuple: "a list, [ … ]",
  object: "an object, { … }",
  record: "an object, { … }",
};
const kindOf = (value: unknown): string =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "a list"
      : typeof value === "string"
        ? "a text"
        : typeof value === "number"
          ? "a number"
          : typeof value === "boolean"
            ? "true or false"
            : "an object";
const either = (all: string[]): string => [...new Set(all)].join(" or ");
const written = (values: readonly unknown[]): string[] => values.map((v) => JSON.stringify(v));
/** What the forms of a value would take, where it is none of them. */
const taken = (issue: z.core.$ZodIssue): string[] =>
  issue.path.length
    ? []
    : issue.code === "invalid_type"
      ? [KINDS[issue.expected] ?? String(issue.expected)]
      : issue.code === "invalid_value"
        ? written(issue.values)
        : issue.code === "invalid_union"
          ? issue.errors.flat().flatMap(taken)
          : [];
const count = (n: number | bigint, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A wrong value where one of these is wanted. */
function wanted(all: string, value: unknown): string {
  if (value === undefined) {
    return `is missing: write ${all}`;
  }
  return `has to be ${all}, not ${kindOf(value)}`;
}

/** The message for an issue the format has no words of its own for. */
export function plain(issue: Raw): string | undefined {
  const value = issue.input;
  switch (issue.code) {
    case "invalid_type": {
      const kind = KINDS[issue.expected] ?? String(issue.expected);
      if (typeof value === "number" && (issue.expected === "number" || issue.expected === "int")) {
        return Number.isFinite(value) ? `has to be ${kind}, not ${value}` : "is a number too large to be read";
      }
      if (
        typeof value === "string" &&
        (issue.expected === "number" || issue.expected === "int") &&
        value.trim() &&
        Number.isFinite(Number(value))
      ) {
        return `has to be ${kind}, not a text: write ${value.trim()}, without quotes`;
      }
      return wanted(kind, value);
    }
    case "invalid_value": {
      const all = either(written(issue.values));
      return value === undefined ? `is missing: write ${all}` : `has to be ${all}`;
    }
    case "invalid_union": {
      const all = either((issue.errors ?? []).flat().flatMap(taken));
      return all ? wanted(all, value) : "fits none of the forms the format allows";
    }
    case "too_small":
    case "too_big": {
      const small = issue.code === "too_small";
      const n = small ? issue.minimum : issue.maximum;
      if (issue.origin === "string") {
        return small && n === 1
          ? "must not be empty"
          : `${small ? "needs at least" : "may have at most"} ${count(n, "character", "characters")}`;
      }
      if (issue.origin === "array" || issue.origin === "set") {
        return `${small ? "needs at least" : "may have at most"} ${count(n, "entry", "entries")}`;
      }
      return issue.inclusive
        ? `has to be ${n} or ${small ? "more" : "less"}`
        : `has to be ${small ? "more" : "less"} than ${n}`;
    }
    case "not_multiple_of":
      return `has to be a multiple of ${issue.divisor}`;
    case "invalid_format":
      return "is not written as the format asks";
    default:
      return undefined;
  }
}
