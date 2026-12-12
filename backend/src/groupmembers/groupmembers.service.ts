import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MemberKickDecision, Prisma } from '../generated/prisma/client';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { AuthenticatedUser } from '../auth/auth.types';
import { reconcileGroupWithdrawal } from '../withdrawalrequests/withdrawal-settlement';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMemberKickRequestDto } from './dto/create-member-kick-request.dto';
import { CreateGroupmemberDto } from './dto/create-groupmember.dto';
import { UpdateGroupmemberDto } from './dto/update-groupmember.dto';

@Injectable()
export class GroupmembersService {
  constructor(private readonly prisma: PrismaService) {}

  async updateMemberRole(
    groupId: number,
    userId: number,
    input: UpdateGroupmemberDto,
    requester: AuthenticatedUser,
  ) {
    if (!input.role) throw new BadRequestException('A role is required');
    const role = input.role.trim().toUpperCase();
    if (!['MEMBER', 'ADMIN'].includes(role)) {
      throw new BadRequestException('Role must be MEMBER or ADMIN');
    }
    return await this.prisma.$transaction(async (tx) => {
      const wallet = await tx.groupWallet.findUnique({
        where: { id: groupId },
        include: { members: true },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (wallet.status && wallet.status.toLowerCase() !== 'active') {
        throw new BadRequestException('Archived group wallets cannot change roles');
      }
      const caller = wallet.members.find((member) => member.userId === requester.id);
      if (
        !caller ||
        (caller.userId !== wallet.ownerId &&
          !['owner', 'admin'].includes(caller.role?.toLowerCase() ?? ''))
      ) {
        throw new ForbiddenException('Only the owner or group admins can change roles');
      }
      const target = wallet.members.find((member) => member.userId === userId);
      if (!target) throw new NotFoundException('Group member not found');
      if ((target.role?.toLowerCase() ?? '') === 'owner') {
        throw new BadRequestException('The group owner role cannot be changed');
      }
      if ((caller.role?.toLowerCase() ?? '') === 'admin' && role === 'MEMBER') {
        throw new ForbiddenException('Only the owner can demote a group admin');
      }
      const updated = await tx.groupMember.update({
        where: { groupId_userId: { groupId, userId } },
        data: { role },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: role === 'ADMIN' ? 'APPOINT_GROUP_ADMIN' : 'DEMOTE_GROUP_ADMIN',
        entityType: 'GroupMember',
        entityId: target.id,
        details: { groupId, targetUserId: userId, role },
      });
      return updated;
    });
  }

  async joinByInviteCode(userId: number, inviteCode: string) {
    const normalizedCode = inviteCode.trim().toUpperCase();
    const group = await this.prisma.groupWallet.findFirst({
      where: {
        inviteCode: { equals: normalizedCode, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (!group) {
      throw new NotFoundException(
        'Invalid invitation code. Please check the code and try again.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${group.id} FOR UPDATE`;
        const wallet = await tx.groupWallet.findUnique({
          where: { id: group.id },
          include: { members: true },
        });
        if (!wallet) {
          throw new NotFoundException(
            'Invalid invitation code. Please check the code and try again.',
          );
        }
        if (wallet.inviteCode.trim().toUpperCase() !== normalizedCode) {
          throw new NotFoundException(
            'Invalid invitation code. Please check the code and try again.',
          );
        }
        if (wallet.status && wallet.status.toLowerCase() !== 'active') {
          throw new BadRequestException(
            'This group wallet is closed and no longer accepts new members.',
          );
        }

        const existingMembership = await tx.groupMember.findUnique({
          where: { groupId_userId: { groupId: wallet.id, userId } },
          select: { id: true },
        });
        if (existingMembership) {
          throw new ConflictException(
            'You are already a member of this group wallet.',
          );
        }

        const membership = await tx.groupMember.create({
          data: { groupId: wallet.id, userId, role: 'MEMBER' },
        });
        await appendAuditEntry(tx, {
          userId,
          action: 'JOIN_GROUP_VIA_INVITE',
          entityType: 'GroupWallet',
          entityId: wallet.id,
          details: {
            groupMemberId: membership.id,
            inviteCode: wallet.inviteCode,
          },
        });

        return tx.groupWallet.findUnique({
          where: { id: wallet.id },
          include: { members: true },
        });
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) {
        throw new ConflictException(
          'You are already a member of this group wallet.',
        );
      }
      throw error;
    }
  }

  async initiateKickRequest(
    groupId: number,
    input: CreateMemberKickRequestDto,
    requester: AuthenticatedUser,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot initiate member kick requests',
      );
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${groupId} FOR UPDATE`;
        const wallet = await tx.groupWallet.findUnique({
          where: { id: groupId },
          include: { members: true },
        });
        if (!wallet) throw new NotFoundException('Group wallet not found');
        if (wallet.status && wallet.status.toLowerCase() !== 'active') {
          throw new BadRequestException(
            'Closed group wallets cannot start kick requests',
          );
        }
        const callerMembership = wallet.members.find(
          (member) => member.userId === requester.id,
        );
        if (
          !callerMembership ||
          (callerMembership.userId !== wallet.ownerId &&
            !['owner', 'admin'].includes(callerMembership.role?.toLowerCase() ?? ''))
        ) {
          throw new ForbiddenException(
            'Only the group owner or group admins can initiate a member kick',
          );
        }
        if (input.targetUserId === wallet.ownerId) {
          throw new BadRequestException('The group owner cannot be kicked');
        }
        if (
          !wallet.members.some(
            (member) => member.userId === input.targetUserId,
          )
        ) {
          throw new NotFoundException(
            'The selected user is not a member of this group wallet',
          );
        }
        const authorityCount = wallet.members.filter((member) =>
          member.userId === wallet.ownerId ||
          ['owner', 'admin'].includes(member.role?.toLowerCase() ?? ''),
        ).length;
        if (authorityCount === 1) {
          await tx.groupMember.delete({
            where: {
              groupId_userId: {
                groupId,
                userId: input.targetUserId,
              },
            },
          });
          await appendAuditEntry(tx, {
            userId: requester.id,
            action: 'KICK_GROUP_MEMBER_DIRECT',
            entityType: 'GroupWallet',
            entityId: groupId,
            details: { targetUserId: input.targetUserId },
          });
          return { direct: true, targetUserId: input.targetUserId };
        }
        const pending = await tx.memberKickRequest.findFirst({
          where: {
            groupId,
            targetUserId: input.targetUserId,
            status: 'PENDING',
          },
          select: { id: true },
        });
        if (pending) {
          throw new ConflictException(
            'A pending kick request already exists for this member.',
          );
        }

        const kickRequest = await tx.memberKickRequest.create({
          data: {
            groupId,
            targetUserId: input.targetUserId,
            initiatedBy: requester.id,
            reason: input.reason?.trim() || null,
            approvalsRequired: 2,
            status: 'PENDING',
          },
          include: {
            targetUser: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            initiator: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            approvals: true,
          },
        });
        await tx.memberKickApproval.create({
          data: {
            kickRequestId: kickRequest.id,
            voterId: requester.id,
            decision: MemberKickDecision.APPROVE,
          },
        });
        await appendAuditEntry(tx, {
          userId: requester.id,
          action: 'INITIATE_MEMBER_KICK',
          entityType: 'MemberKickRequest',
          entityId: kickRequest.id,
          details: {
            groupId,
            targetUserId: input.targetUserId,
            reason: input.reason?.trim() || null,
          },
        });
        return this.withKickCounts(kickRequest, requester.id);
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) {
        throw new ConflictException(
          'A pending kick request already exists for this member.',
        );
      }
      throw error;
    }
  }

  async listKickRequests(groupId: number, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot access member kick requests',
      );
    }
    const wallet = await this.prisma.groupWallet.findUnique({
      where: { id: groupId },
      select: { id: true, ownerId: true },
    });
    if (!wallet) throw new NotFoundException('Group wallet not found');
    const membership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: requester.id } },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only group members can view member kick requests',
      );
    }
    const activeMembers = await this.prisma.groupMember.findMany({
      where: { groupId },
      select: { userId: true, role: true },
    });
    const eligibleVoterIds = new Set(
      activeMembers
        .filter((member) =>
          member.userId === wallet.ownerId ||
          ['owner', 'admin'].includes(member.role?.toLowerCase() ?? ''),
        )
        .map((member) => member.userId),
    );
    const requests = await this.prisma.memberKickRequest.findMany({
      where: { groupId, status: 'PENDING' },
      include: {
        targetUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            fullName: true,
            nickname: true,
          },
        },
        initiator: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            fullName: true,
            nickname: true,
          },
        },
        approvals: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return requests.map((request) =>
      this.withKickCounts(
        request,
        requester.id,
        eligibleVoterIds,
      ),
    );
  }

  async voteOnKickRequest(
    requestId: number,
    decision: 'APPROVE' | 'REJECT',
    requester: AuthenticatedUser,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot vote on member kick requests',
      );
    }
    const initialRequest = await this.prisma.memberKickRequest.findUnique({
      where: { id: requestId },
      select: { groupId: true },
    });
    if (!initialRequest) {
      throw new NotFoundException('Member kick request not found');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${initialRequest.groupId} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "member_kick_requests" WHERE "id" = ${requestId} FOR UPDATE`;
        const kickRequest = await tx.memberKickRequest.findUniqueOrThrow({
          where: { id: requestId },
          include: {
            group: { include: { members: true } },
            targetUser: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            initiator: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            approvals: true,
          },
        });
        if (kickRequest.status !== 'PENDING') {
          throw new ConflictException('This kick request is no longer pending');
        }
        if (requester.id === kickRequest.targetUserId) {
          throw new ForbiddenException(
            'The member being kicked cannot vote on the request',
          );
        }
        const callerMembership = kickRequest.group.members.find(
          (member) => member.userId === requester.id,
        );
        if (
          !callerMembership ||
          (callerMembership.userId !== kickRequest.group.ownerId &&
            !['owner', 'admin'].includes(callerMembership.role?.toLowerCase() ?? ''))
        ) {
          throw new ForbiddenException(
            'Only group owners or admins can vote on a kick request',
          );
        }

        const voteDecision =
          decision === 'APPROVE'
            ? MemberKickDecision.APPROVE
            : MemberKickDecision.REJECT;
        const vote = await tx.memberKickApproval.create({
          data: {
            kickRequestId: requestId,
            voterId: requester.id,
            decision: voteDecision,
          },
        });
        const eligibleVoterIds = new Set(
          kickRequest.group.members
            .filter(
              (member) =>
                member.userId !== kickRequest.targetUserId &&
                (member.userId === kickRequest.group.ownerId ||
                  ['owner', 'admin'].includes(member.role?.toLowerCase() ?? '')),
            )
            .map((member) => member.userId),
        );
        const approvals = [...kickRequest.approvals, vote].filter((item) =>
          eligibleVoterIds.has(item.voterId),
        );
        const approvalCount = approvals.filter(
          (item) => item.decision === 'APPROVE',
        ).length;
        const rejectionCount = approvals.filter(
          (item) => item.decision === 'REJECT',
        ).length;
        const eligibleVoterCount = eligibleVoterIds.size;
        const remainingVoters = eligibleVoterCount - approvals.length;
        const canStillReachQuorum =
          approvalCount + remainingVoters >= kickRequest.approvalsRequired;

        await appendAuditEntry(tx, {
          userId: requester.id,
          action: 'VOTE_MEMBER_KICK',
          entityType: 'MemberKickRequest',
          entityId: requestId,
          details: { decision, approvalCount, rejectionCount },
        });

        if (approvalCount >= kickRequest.approvalsRequired) {
          const targetMembership = kickRequest.group.members.find(
            (member) => member.userId === kickRequest.targetUserId,
          );
          if (!targetMembership) {
            throw new ConflictException(
              'The target is no longer a member of this group wallet',
            );
          }
          await tx.groupMember.delete({
            where: {
              groupId_userId: {
                groupId: kickRequest.groupId,
                userId: kickRequest.targetUserId,
              },
            },
          });
          await tx.memberKickRequest.update({
            where: { id: requestId },
            data: { status: 'APPROVED' },
          });
          await appendAuditEntry(tx, {
            userId: requester.id,
            action: 'KICK_GROUP_MEMBER',
            entityType: 'GroupWallet',
            entityId: kickRequest.groupId,
            details: {
              kickRequestId: requestId,
              targetUserId: kickRequest.targetUserId,
              approvals: approvalCount,
            },
          });
          await this.clampPendingWithdrawalQuorums(
            tx,
            kickRequest.groupId,
            kickRequest.group.members.length - 1,
            requester.id,
          );
        } else if (!canStillReachQuorum) {
          await tx.memberKickRequest.update({
            where: { id: requestId },
            data: { status: 'REJECTED' },
          });
        }

        const updatedRequest = await tx.memberKickRequest.findUniqueOrThrow({
          where: { id: requestId },
          include: {
            targetUser: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            initiator: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
              },
            },
            approvals: true,
          },
        });
        return this.withKickCounts(
          updatedRequest,
          requester.id,
          eligibleVoterIds,
        );
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) {
        throw new ConflictException('You have already voted on this request');
      }
      if (this.isCode(error, 'P2025')) {
        throw new NotFoundException('Member kick request not found');
      }
      throw error;
    }
  }

  async cancelKickRequest(requestId: number, requester: AuthenticatedUser) {
    const initialRequest = await this.prisma.memberKickRequest.findUnique({
      where: { id: requestId },
      select: { groupId: true },
    });
    if (!initialRequest) {
      throw new NotFoundException('Member kick request not found');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${initialRequest.groupId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "member_kick_requests" WHERE "id" = ${requestId} FOR UPDATE`;
      const kickRequest = await tx.memberKickRequest.findUnique({
        where: { id: requestId },
        include: { approvals: true },
      });
      if (!kickRequest) {
        throw new NotFoundException('Member kick request not found');
      }
      const wallet = await tx.groupWallet.findUnique({
        where: { id: kickRequest.groupId },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (requester.role === 'admin' || wallet.ownerId !== requester.id) {
        throw new ForbiddenException(
          'Only the group owner can cancel a kick request',
        );
      }
      if (kickRequest.status !== 'PENDING') {
        throw new ConflictException('Only pending kick requests can be cancelled');
      }
      const cancelled = await tx.memberKickRequest.update({
        where: { id: requestId },
        data: { status: 'CANCELLED' },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: 'CANCEL_MEMBER_KICK',
        entityType: 'MemberKickRequest',
        entityId: requestId,
        details: { groupId: kickRequest.groupId },
      });
      return cancelled;
    });
  }

  private async clampPendingWithdrawalQuorums(
    tx: Prisma.TransactionClient,
    groupId: number,
    remainingMembers: number,
    actorId: number,
  ) {
    const maxApprovals = Math.max(0, remainingMembers - 1);
    const requests = (await tx.withdrawalRequest.findMany({
      where: { groupId, status: 'pending' },
      include: { approvals: true },
    })) ?? [];
    for (const request of requests) {
      const requiredApprovals = Math.min(
        request.approvalsRequiredSnapshot,
        maxApprovals,
      );
      if (requiredApprovals < request.approvalsRequiredSnapshot) {
        await tx.withdrawalRequest.update({
          where: { id: request.id },
          data: { approvalsRequiredSnapshot: requiredApprovals },
        });
      }
      await reconcileGroupWithdrawal(tx, request.id, actorId);
    }
  }

  private withKickCounts<
    T extends {
      targetUserId: number;
      approvals: Array<{ decision: string; voterId: number }>;
    },
  >(
    request: T,
    currentUserId: number,
    activeMemberIds?: ReadonlySet<number>,
  ) {
    const eligibleApprovals = (request.approvals ?? []).filter(
      (approval) =>
        approval.voterId !== request.targetUserId &&
        (!activeMemberIds || activeMemberIds.has(approval.voterId)),
    );
    return {
      ...request,
      approvalCount: eligibleApprovals.filter(
        (approval) => approval.decision === 'APPROVE',
      ).length,
      currentUserVoted: eligibleApprovals.some(
        (approval) => approval.voterId === currentUserId,
      ),
    };
  }

  async create(input: CreateGroupmemberDto) {
    if (input.groupId === undefined || input.userId === undefined) {
      throw new BadRequestException(
        'groupId and userId are required when creating a group membership directly',
      );
    }
    try {
      return await this.prisma.groupMember.create({
        data: { groupId: input.groupId, userId: input.userId, role: input.role ?? 'member' },
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('User is already a member');
      throw error;
    }
  }

  findAll() {
    return this.prisma.groupMember.findMany({ include: { user: true, group: true }, orderBy: { id: 'asc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.groupMember.findUnique({ where: { id }, include: { user: true, group: true } });
    if (!item) throw new NotFoundException('Group member not found');
    return item;
  }

  async update(id: number, input: UpdateGroupmemberDto) {
    try {
      return await this.prisma.groupMember.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group member not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.groupMember.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group member not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
