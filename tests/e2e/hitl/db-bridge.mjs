import { createRequire } from "node:module";
import path from "node:path";

const backendDir = process.env.HITL_E2E_BACKEND_DIR || process.cwd();
const databaseUrl = process.env.HITL_E2E_DATABASE_URL;

if (!databaseUrl) {
  throw new Error("HITL_E2E_DATABASE_URL is required for db-bridge");
}

const requireFromBe = createRequire(path.join(backendDir, "package.json"));
const { PrismaClient, BoardRole, CardPriority, ListStatusGroup, SystemRole, WorkspaceRole } =
  requireFromBe("@prisma/client");
const bcrypt = requireFromBe("bcrypt");

const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
});

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

async function handleAction(action, payload) {
  switch (action) {
    case "seed-run": {
      const { runId, password } = payload;
      const passwordHash = await bcrypt.hash(password, 10);

      const [owner, pm, member, outsider, admin] = await Promise.all([
        prisma.user.create({
          data: {
            email: `owner-${runId}@example.com`,
            fullName: `Owner ${runId}`,
            passwordHash,
            systemRole: SystemRole.USER,
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            email: `pm-${runId}@example.com`,
            fullName: `PM ${runId}`,
            passwordHash,
            systemRole: SystemRole.USER,
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            email: `member-${runId}@example.com`,
            fullName: `Member ${runId}`,
            passwordHash,
            systemRole: SystemRole.USER,
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            email: `outsider-${runId}@example.com`,
            fullName: `Outsider ${runId}`,
            passwordHash,
            systemRole: SystemRole.USER,
            status: "ACTIVE",
          },
        }),
        prisma.user.create({
          data: {
            email: `admin-${runId}@example.com`,
            fullName: `Admin ${runId}`,
            passwordHash,
            systemRole: SystemRole.SYSTEM_ADMIN,
            status: "ACTIVE",
          },
        }),
      ]);

      const workspace = await prisma.workspace.create({
        data: {
          name: `HITL E2E WS ${runId}`,
          domainCategory: "SOFTWARE",
          memberships: {
            create: [
              { userId: owner.id, role: WorkspaceRole.OWNER },
              { userId: pm.id, role: WorkspaceRole.MEMBER },
              { userId: member.id, role: WorkspaceRole.MEMBER },
            ],
          },
        },
      });

      const board = await prisma.board.create({
        data: {
          workspaceId: workspace.id,
          name: `HITL E2E Board ${runId}`,
          cardCounter: 2,
          memberships: {
            create: [
              { userId: pm.id, role: BoardRole.PM },
              { userId: member.id, role: BoardRole.MEMBER },
            ],
          },
          lists: {
            create: [
              { name: "To Do", statusGroup: ListStatusGroup.TODO, position: 1024 },
              { name: "In Progress", statusGroup: ListStatusGroup.IN_PROGRESS, position: 2048 },
              { name: "Done", statusGroup: ListStatusGroup.DONE, position: 3072 },
            ],
          },
        },
        include: { lists: true },
      });

      const todoList = board.lists.find((l) => l.name === "To Do");
      const inProgressList = board.lists.find((l) => l.name === "In Progress");
      const doneList = board.lists.find((l) => l.name === "Done");

      const upstreamCard = await prisma.card.create({
        data: {
          boardId: board.id,
          listId: todoList.id,
          cardKey: "HITL-1",
          title: `Upstream dependency card ${runId}`,
          priority: CardPriority.HIGH,
          position: 1024,
        },
      });

      const dependentCard = await prisma.card.create({
        data: {
          boardId: board.id,
          listId: inProgressList.id,
          cardKey: "HITL-2",
          title: `Target move card ${runId}`,
          priority: CardPriority.MEDIUM,
          position: 1024,
        },
      });

      await prisma.cardDependency.create({
        data: {
          cardId: dependentCard.id,
          dependsOnCardId: upstreamCard.id,
        },
      });

      return {
        runId,
        workspaceId: workspace.id,
        boardId: board.id,
        lists: {
          todoId: todoList.id,
          inProgressId: inProgressList.id,
          doneId: doneList.id,
        },
        cards: {
          upstreamId: upstreamCard.id,
          upstreamUpdatedAt: upstreamCard.updatedAt.toISOString(),
          dependentId: dependentCard.id,
          dependentUpdatedAt: dependentCard.updatedAt.toISOString(),
        },
        users: {
          owner: { id: owner.id, email: owner.email },
          pm: { id: pm.id, email: pm.email },
          member: { id: member.id, email: member.email },
          outsider: { id: outsider.id, email: outsider.email },
          admin: { id: admin.id, email: admin.email },
        },
      };
    }

    case "create-proposal": {
      const {
        boardId,
        requestedBy,
        actionType,
        summary,
        payloadJson,
        targetSnapshotsJson,
        expiresOffsetMs = 24 * 60 * 60 * 1000,
      } = payload;
      const proposal = await prisma.aiProposal.create({
        data: {
          boardId,
          requestedBy,
          actionType,
          status: "PENDING",
          summary,
          payloadJson,
          ...(targetSnapshotsJson ? { targetSnapshotsJson } : {}),
          expiresAt: new Date(Date.now() + expiresOffsetMs),
        },
      });
      return {
        id: proposal.id,
        status: proposal.status,
        expiresAt: proposal.expiresAt.toISOString(),
      };
    }

    case "get-card-updated-at": {
      const card = await prisma.card.findUnique({
        where: { id: payload.cardId },
        select: { id: true, listId: true, title: true, updatedAt: true },
      });
      return card
        ? { ...card, updatedAt: card.updatedAt.toISOString() }
        : null;
    }

    case "get-proposal": {
      const proposal = await prisma.aiProposal.findUnique({
        where: { id: payload.proposalId },
        select: {
          id: true,
          status: true,
          actionType: true,
          messageId: true,
          decisionResultJson: true,
          expiresAt: true,
        },
      });
      return proposal
        ? { ...proposal, expiresAt: proposal.expiresAt.toISOString() }
        : null;
    }

    case "count-cards": {
      const where = {
        boardId: payload.boardId,
        deletedAt: null,
        ...(payload.titleContains
          ? { title: { contains: payload.titleContains } }
          : {}),
      };
      const count = await prisma.card.count({ where });
      return { count };
    }

    case "get-activity-logs": {
      const logs = await prisma.activityLog.findMany({
        where: {
          boardId: payload.boardId,
          ...(payload.action ? { action: payload.action } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      return {
        logs: payload.proposalId
          ? logs.filter((log) => {
              const details = log.details;
              return (
                details &&
                typeof details === "object" &&
                details.proposalId === payload.proposalId
              );
            })
          : logs,
      };
    }

    case "cleanup-run": {
      const { workspaceId, boardId, userIds } = payload;
      if (boardId) {
        await prisma.activityLog.deleteMany({ where: { boardId } });
        await prisma.aiProposal.deleteMany({ where: { boardId } });
        await prisma.aiConversation.deleteMany({ where: { boardId } });
      }
      if (workspaceId) {
        await prisma.workspace.deleteMany({ where: { id: workspaceId } });
      }
      if (Array.isArray(userIds) && userIds.length > 0) {
        await prisma.activityLog.deleteMany({ where: { actorId: { in: userIds } } });
        await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      return { cleaned: true };
    }

    default:
      throw new Error(`Unknown db-bridge action: ${action}`);
  }
}

async function main() {
  const raw = await readStdin();
  const { action, payload } = JSON.parse(raw || "{}");
  const result = await handleAction(action, payload ?? {});
  process.stdout.write(JSON.stringify({ ok: true, data: result }));
}

main()
  .catch((err) => {
    process.stderr.write(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
