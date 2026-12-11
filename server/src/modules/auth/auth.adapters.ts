import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { PasswordHasher, Role, TokenClaims, TokenSigner } from "./auth.port";

export class BcryptHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }

  async verify(password: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(password, passwordHash);
  }
}

export class JwtTokenSigner implements TokenSigner {
  private readonly secret: string;

  constructor(secret: string) {
    this.secret = secret;
  }

  sign(claims: TokenClaims): string {
    return jwt.sign(
      { email: claims.email, role: claims.role },
      this.secret,
      { subject: claims.sub, algorithm: "HS256", expiresIn: "7d" },
    );
  }

  verify(token: string): TokenClaims {
    const payload = jwt.verify(token, this.secret, { algorithms: ["HS256"] });
    if (
      typeof payload !== "object" ||
      payload === null ||
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      (payload.role !== "user" && payload.role !== "admin")
    ) {
      throw new Error("Invalid token payload");
    }
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role as Role,
    };
  }
}
