import { describe, expect, it } from "vitest";
import { AuthService } from "../../src/modules/auth/auth.service";
import type {
  NewUser,
  PasswordHasher,
  TokenClaims,
  UserRecord,
  UserRepository,
} from "../../src/modules/auth/auth.port";
import { AppError } from "../../src/shared/errors";

class InMemoryUsers implements UserRepository {
  readonly users: UserRecord[] = [];
  private seq = 0;

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async create(data: NewUser): Promise<UserRecord> {
    this.seq += 1;
    const user: UserRecord = {
      id: `user-${this.seq}`,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      createdAt: new Date(),
    };
    this.users.push(user);
    return user;
  }
}

const fakeHasher: PasswordHasher = {
  async hash(password: string) {
    return `hashed:${password}`;
  },
  async verify(password: string, passwordHash: string) {
    return passwordHash === `hashed:${password}`;
  },
};

const fakeTokens = {
  sign(claims: TokenClaims) {
    return `token.${claims.sub}.${claims.role}`;
  },
  verify(token: string): TokenClaims {
    const [, sub, role] = token.split(".");
    return { sub, email: "", role: role as TokenClaims["role"] };
  },
};

function makeService() {
  const users = new InMemoryUsers();
  const service = new AuthService({
    users,
    hasher: fakeHasher,
    tokens: fakeTokens,
  });
  return { users, service };
}

describe("AuthService.register", () => {
  it("normalizes email, hashes password, forces role user, returns token", async () => {
    const { users, service } = makeService();

    const result = await service.register({
      email: "  Person@Example.COM ",
      password: "secret123",
    } as never);

    expect(result.user.email).toBe("person@example.com");
    expect(result.user.role).toBe("user");
    expect(result.token).toBe("token.user-1.user");
    expect(users.users[0]?.passwordHash).toBe("hashed:secret123");
    expect(users.users[0]?.passwordHash).not.toBe("secret123");
  });

  it("ignores a role supplied in the input", async () => {
    const { service } = makeService();

    const result = await service.register({
      email: "sneaky@example.com",
      password: "secret123",
      role: "admin",
    } as never);

    expect(result.user.role).toBe("user");
  });

  it("rejects duplicate email with 409 email_taken", async () => {
    const { service } = makeService();
    await service.register({ email: "dup@example.com", password: "secret123" });

    const err = await service
      .register({ email: "DUP@example.com", password: "other1234" })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 409, code: "email_taken" });
  });
});

describe("AuthService.login", () => {
  it("returns a token for valid credentials", async () => {
    const { service } = makeService();
    await service.register({ email: "a@example.com", password: "secret123" });

    const result = await service.login({
      email: "a@example.com",
      password: "secret123",
    });

    expect(result.token).toBe("token.user-1.user");
    expect(result.user.email).toBe("a@example.com");
  });

  it("returns the same generic 401 for unknown email and wrong password", async () => {
    const { service } = makeService();
    await service.register({ email: "a@example.com", password: "secret123" });

    const unknownErr = await service
      .login({ email: "ghost@example.com", password: "secret123" })
      .catch((e: unknown) => e);
    const wrongErr = await service
      .login({ email: "a@example.com", password: "wrong-password" })
      .catch((e: unknown) => e);

    expect(unknownErr).toMatchObject({
      status: 401,
      code: "invalid_credentials",
    });
    expect(wrongErr).toMatchObject({
      status: 401,
      code: "invalid_credentials",
    });
    expect((wrongErr as Error).message).toBe((unknownErr as Error).message);
  });
});

describe("AuthService.seedAdmin", () => {
  it("creates the admin once and is a no-op on the second run", async () => {
    const { users, service } = makeService();

    const first = await service.seedAdmin({
      email: "Admin@Example.com",
      password: "admin-secret",
    });
    const second = await service.seedAdmin({
      email: "admin@example.com",
      password: "different-password",
    });

    expect(first?.role).toBe("admin");
    expect(second?.id).toBe(first?.id);
    expect(users.users).toHaveLength(1);

    const login = await service.login({
      email: "admin@example.com",
      password: "admin-secret",
    });
    expect(login.user.role).toBe("admin");
  });

  it("rejects seeding when the email already belongs to a non-admin user", async () => {
    const { service } = makeService();
    await service.register({ email: "taken@example.com", password: "secret123" });
    await expect(
      service.seedAdmin({ email: "taken@example.com", password: "admin-secret" }),
    ).rejects.toMatchObject({ status: 409, code: "admin_email_conflict" });
  });
});
