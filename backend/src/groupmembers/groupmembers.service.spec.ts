import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupmembersService } from './groupmembers.service';

describe('GroupmembersService', () => {
  let service: GroupmembersService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupmembersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<GroupmembersService>(GroupmembersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists group members with related users and wallets', async () => {
    prisma.groupMember.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.groupMember.findMany).toHaveBeenCalledWith({
      include: { user: true, group: true },
      orderBy: { id: 'asc' },
    });
  });

  it('joins an active wallet using a trimmed, case-insensitive invite code and audits it', async () => {
    const wallet = {
      id: 8,
      name: 'Trip fund',
      inviteCode: 'NB-GRP-8X4K2P',
      status: 'active',
      members: [],
    };
    const joinedWallet = {
      ...wallet,
      members: [{ id: 12, userId: 7, role: 'MEMBER' }],
    };
    prisma.groupWallet.findFirst.mockResolvedValue({ id: 8 });
    prisma.groupWallet.findUnique
      .mockResolvedValueOnce(wallet)
      .mockResolvedValueOnce(joinedWallet);
    prisma.groupMember.findUnique.mockResolvedValue(null);
    prisma.groupMember.create.mockResolvedValue({ id: 12 });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 24 });

    await expect(
      service.joinByInviteCode(7, ' nb-grp-8x4k2p '),
    ).resolves.toEqual(joinedWallet);

    expect(prisma.groupWallet.findFirst).toHaveBeenCalledWith({
      where: {
        inviteCode: { equals: 'NB-GRP-8X4K2P', mode: 'insensitive' },
      },
      select: { id: true },
    });
    expect(prisma.groupMember.create).toHaveBeenCalledWith({
      data: { groupId: 8, userId: 7, role: 'MEMBER' },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'JOIN_GROUP_VIA_INVITE',
          entityType: 'GroupWallet',
          entityId: 8,
          userId: 7,
          hash: expect.any(String),
        }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('returns a clear not-found error for an invalid invite code', async () => {
    prisma.groupWallet.findFirst.mockResolvedValue(null);

    await expect(
      service.joinByInviteCode(7, 'invalid-code'),
    ).rejects.toThrow(
      new NotFoundException(
        'Invalid invitation code. Please check the code and try again.',
      ),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects joining a closed wallet', async () => {
    prisma.groupWallet.findFirst.mockResolvedValue({ id: 8 });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      inviteCode: 'NB-GRP-8X4K2P',
      status: 'closed',
      members: [],
    });

    await expect(service.joinByInviteCode(7, 'NB-GRP-8X4K2P')).rejects.toThrow(
      new BadRequestException(
        'This group wallet is closed and no longer accepts new members.',
      ),
    );
    expect(prisma.groupMember.create).not.toHaveBeenCalled();
  });

  it('rejects an invite code changed after its initial lookup', async () => {
    prisma.groupWallet.findFirst.mockResolvedValue({ id: 8 });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      inviteCode: 'NB-GRP-UPDATED',
      status: 'active',
      members: [],
    });

    await expect(
      service.joinByInviteCode(7, 'NB-GRP-8X4K2P'),
    ).rejects.toThrow(
      new NotFoundException(
        'Invalid invitation code. Please check the code and try again.',
      ),
    );
    expect(prisma.groupMember.create).not.toHaveBeenCalled();
  });

  it('returns a conflict instead of duplicating an existing membership', async () => {
    prisma.groupWallet.findFirst.mockResolvedValue({ id: 8 });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      inviteCode: 'NB-GRP-8X4K2P',
      status: 'active',
      members: [],
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 12 });

    await expect(service.joinByInviteCode(7, 'NB-GRP-8X4K2P')).rejects.toThrow(
      new ConflictException(
        'You are already a member of this group wallet.',
      ),
    );
    expect(prisma.groupMember.create).not.toHaveBeenCalled();
  });

  it('allows only the owner to initiate a kick when two eligible voters exist', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      status: 'active',
      members: [
        { userId: 7, role: 'owner' },
        { userId: 8, role: 'member' },
        { userId: 9, role: 'admin' },
      ],
    });
    prisma.memberKickRequest.findFirst.mockResolvedValue(null);
    prisma.memberKickRequest.create.mockResolvedValue({
      id: 11,
      groupId: 8,
      targetUserId: 8,
      initiatedBy: 7,
      reason: 'Repeated policy violations',
      approvalsRequired: 2,
      status: 'PENDING',
      approvals: [],
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 25 });

    await expect(
      service.initiateKickRequest(
        8,
        { targetUserId: 8, reason: 'Repeated policy violations' },
        { id: 7, email: 'owner@example.com', role: 'member' },
      ),
    ).resolves.toMatchObject({
      status: 'PENDING',
      approvalCount: 0,
      currentUserVoted: false,
    });
    expect(prisma.memberKickRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          groupId: 8,
          targetUserId: 8,
          initiatedBy: 7,
          approvalsRequired: 2,
          status: 'PENDING',
        }),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'INITIATE_MEMBER_KICK',
        }),
      }),
    );
  });

  it('forbids a non-owner from initiating a kick', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      status: 'active',
      members: [
        { userId: 7, role: 'owner' },
        { userId: 8, role: 'member' },
        { userId: 9, role: 'member' },
      ],
    });

    await expect(
      service.initiateKickRequest(
        8,
        { targetUserId: 9 },
        { id: 8, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.memberKickRequest.create).not.toHaveBeenCalled();
  });

  it('lists pending kick requests with active approval counts and current vote state', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({ id: 8, ownerId: 7 });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 12 });
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.memberKickRequest.findMany.mockResolvedValue([
      {
        id: 11,
        groupId: 8,
        targetUserId: 8,
        initiatedBy: 7,
        approvalsRequired: 2,
        status: 'PENDING',
        targetUser: { id: 8, fullName: 'Target' },
        initiator: { id: 7, fullName: 'Owner' },
        approvals: [
          { voterId: 9, decision: 'APPROVE' },
          { voterId: 8, decision: 'APPROVE' },
          { voterId: 7, decision: 'APPROVE' },
        ],
      },
    ]);

    await expect(
      service.listKickRequests(8, {
        id: 7,
        email: 'owner@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject([
      { approvalCount: 1, currentUserVoted: true },
    ]);
  });

  it('requires two eligible non-target members to initiate a kick', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      status: 'active',
      members: [{ userId: 7 }, { userId: 8 }],
    });

    await expect(
      service.initiateKickRequest(
        8,
        { targetUserId: 8 },
        { id: 7, email: 'owner@example.com', role: 'member' },
      ),
    ).resolves.toMatchObject({ direct: true, targetUserId: 8 });
    expect(prisma.memberKickRequest.create).not.toHaveBeenCalled();
  });

  it('removes a target after the second vote and clamps pending withdrawal quorum', async () => {
    const request = {
      id: 11,
      groupId: 8,
      targetUserId: 8,
      initiatedBy: 7,
      approvalsRequired: 2,
      status: 'PENDING',
      targetUser: { id: 8, nickname: 'Target' },
      initiator: { id: 7, nickname: 'Owner' },
      group: {
        ownerId: 7,
        members: [
          { userId: 7, role: 'owner' },
          { userId: 8, role: 'member' },
          { userId: 9, role: 'admin' },
        ],
      },
      approvals: [{ id: 5, voterId: 9, decision: 'APPROVE' }],
    };
    const updatedRequest = {
      ...request,
      status: 'APPROVED',
      approvals: [
        ...request.approvals,
        { id: 6, voterId: 7, decision: 'APPROVE' },
      ],
    };
    prisma.memberKickRequest.findUnique.mockResolvedValue({ groupId: 8 });
    prisma.memberKickRequest.findUniqueOrThrow
      .mockResolvedValueOnce(request)
      .mockResolvedValueOnce(updatedRequest);
    prisma.memberKickApproval.create.mockResolvedValue({
      id: 6,
      voterId: 7,
      decision: 'APPROVE',
    });
    prisma.memberKickRequest.update.mockResolvedValue(updatedRequest);
    prisma.withdrawalRequest.findMany.mockResolvedValue([
      {
        id: 31,
        groupId: 8,
        requestedBy: 7,
        amount: { toFixed: () => '10.00' },
        approvalsRequiredSnapshot: 2,
        approvals: [],
      },
    ]);
    prisma.withdrawalRequest.findUnique.mockResolvedValue({ groupId: 8 });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue({
      id: 31,
      groupId: 8,
      requestedBy: 7,
      status: 'pending',
    });
    prisma.groupWallet.findUnique.mockResolvedValue({ approvalsRequired: 3 });
    prisma.groupMember.count.mockResolvedValue(2);
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 26 });

    await expect(
      service.voteOnKickRequest(11, 'APPROVE', {
        id: 7,
        email: 'owner@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({
      status: 'APPROVED',
      approvalCount: 2,
    });
    expect(prisma.groupMember.delete).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 8, userId: 8 } },
    });
    expect(prisma.memberKickRequest.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { status: 'APPROVED' },
    });
    expect(prisma.withdrawalRequest.update).toHaveBeenCalledWith({
      where: { id: 31 },
      data: { approvalsRequiredSnapshot: 1 },
    });
  });

  it('marks a kick rejected when remaining voters cannot reach two approvals', async () => {
    const request = {
      id: 11,
      groupId: 8,
      targetUserId: 8,
      approvalsRequired: 2,
      status: 'PENDING',
      targetUser: { id: 8 },
      initiator: { id: 7 },
      group: {
        ownerId: 7,
        members: [
          { userId: 7, role: 'owner' },
          { userId: 8, role: 'member' },
          { userId: 9, role: 'admin' },
        ],
      },
      approvals: [],
    };
    prisma.memberKickRequest.findUnique.mockResolvedValue({ groupId: 8 });
    prisma.memberKickRequest.findUniqueOrThrow
      .mockResolvedValueOnce(request)
      .mockResolvedValueOnce({ ...request, status: 'REJECTED' });
    prisma.memberKickApproval.create.mockResolvedValue({
      id: 6,
      voterId: 9,
      decision: 'REJECT',
    });
    prisma.memberKickRequest.update.mockResolvedValue({
      ...request,
      status: 'REJECTED',
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 27 });

    await expect(
      service.voteOnKickRequest(11, 'REJECT', {
        id: 9,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({ status: 'REJECTED' });
    expect(prisma.groupMember.delete).not.toHaveBeenCalled();
  });
});
