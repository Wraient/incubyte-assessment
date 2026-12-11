import type { PrismaClient } from "@prisma/client";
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
    return this.prisma.user.create({ data });
  }
}
