import { AppError } from "../../shared/errors";
import type {
  AuthServiceDeps,
  Role,
  UserRecord,
} from "./auth.port";

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

export interface AuthResult {
  user: AuthUser;
  token: string;
}

export interface Credentials {
  email: string;
  password: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class AuthService {
  private readonly deps: AuthServiceDeps;

  constructor(deps: AuthServiceDeps) {
    this.deps = deps;
  }

  async register(input: Credentials): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const existing = await this.deps.users.findByEmail(email);
    if (existing) {
      throw new AppError(409, "email_taken", "Email already registered");
    }
    const passwordHash = await this.deps.hasher.hash(input.password);
    const user = await this.deps.users.create({
      email,
      passwordHash,
      role: "user",
    });
    return this.issue(user);
  }

  async login(input: Credentials): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const user = await this.deps.users.findByEmail(email);
    const valid =
      user !== null &&
      (await this.deps.hasher.verify(input.password, user.passwordHash));
    if (!user || !valid) {
      throw new AppError(401, "invalid_credentials", "Invalid email or password");
    }
    return this.issue(user);
  }

  async seedAdmin(input: Credentials): Promise<AuthUser | null> {
    const email = normalizeEmail(input.email);
    const existing = await this.deps.users.findByEmail(email);
    if (existing) {
      if (existing.role !== "admin") {
        throw new AppError(
          409,
          "admin_email_conflict",
          "ADMIN_EMAIL is already registered as a non-admin user",
        );
      }
      return this.toUser(existing);
    }
    const passwordHash = await this.deps.hasher.hash(input.password);
    try {
      const user = await this.deps.users.create({
        email,
        passwordHash,
        role: "admin",
      });
      return this.toUser(user);
    } catch (err) {
      if (err instanceof AppError && err.code === "email_taken") {
        const raced = await this.deps.users.findByEmail(email);
        if (raced) return this.toUser(raced);
      }
      throw err;
    }
  }

  private issue(user: UserRecord): AuthResult {
    const token = this.deps.tokens.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    return { user: this.toUser(user), token };
  }

  private toUser(user: UserRecord): AuthUser {
    return { id: user.id, email: user.email, role: user.role };
  }
}
