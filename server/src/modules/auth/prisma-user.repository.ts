import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors";
import type { NewUser, UserRecord, UserRepository } from "./auth.port";

export class PrismaUserRepository implements UserRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    return user;
  }

  async create(data: NewUser): Promise<UserRecord> {
    try {
      return await this.prisma.user.create({ data });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new AppError(409, "email_taken", "Email already registered");
      }
      throw err;
    }
  }
}
