export type UserRole = "admin" | "user";

export type User = {
  role: UserRole;
  username: string;
};