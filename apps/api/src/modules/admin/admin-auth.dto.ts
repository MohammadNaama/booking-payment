import { ValidationError } from "../../shared/app-error";

export type AdminLoginDto = {
  username: string;
  password: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Provide valid administrator credentials.");
  }

  return value as Record<string, unknown>;
}

export function parseAdminLoginDto(value: unknown): AdminLoginDto {
  const input = asRecord(value);
  const { username, password } = input;

  if (
    typeof username !== "string" ||
    username.trim().length === 0 ||
    username.length > 100 ||
    typeof password !== "string" ||
    password.length === 0 ||
    password.length > 256
  ) {
    throw new ValidationError("Provide valid administrator credentials.");
  }

  return { username: username.trim(), password };
}
