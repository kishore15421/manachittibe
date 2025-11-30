const prisma = require('../db/prisma');
const { getSocket } = require('../lib/socket');
const { parsePagination, buildOrderBy, buildSearchFilter } = require('../utils/query');

async function listAuctions(req, res) {
  const { page, pageSize, skip, take } = parsePagination(req.query);
  const orderBy = buildOrderBy(
    req.query,
    ['createdAt', 'periodMonth', 'status', 'closedAt'],
    [{ periodMonth: 'desc' }, { createdAt: 'desc' }]
  );
  const searchFilter = buildSearchFilter(req.query.search, ['periodMonth', 'group.name']);
  const { role, tenantId, id: userId } = req.user;

  try {
    const where = {};
    if (role === 'SUPER_ADMIN') {
      if (req.query.tenantId) {
        where.tenantId = req.query.tenantId;
      }
    } else {
      where.tenantId = tenantId;
    }
    if (role === 'MEMBER') {
      where.group = {
        memberships: {
          some: { userId, isActive: true },
        },
      };
    }
    if (req.query.groupId) {
      where.groupId = req.query.groupId;
    }
    if (req.query.status) {
      where.status = req.query.status;
    }
    if (req.query.periodMonth) {
      where.periodMonth = req.query.periodMonth;
    }
    if (searchFilter) {
      where.OR = searchFilter.OR;
    }

    const [auctions, total] = await Promise.all([
      prisma.auction.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          group: { select: { id: true, name: true } },
          winner: {
            include: {
              membership: {
                include: {
                  user: { select: { id: true, displayName: true } },
                  group: { select: { id: true, name: true } },
                },
              },
            },
          },
          _count: { select: { bids: true } },
        },
      }),
      prisma.auction.count({ where }),
    ]);

    return res.json({
      data: auctions,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('List auctions error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createAuction(req, res) {
  const { groupId } = req.params;
  const { periodMonth } = req.body || {};
  if (!periodMonth) {
    return res.status(400).json({ message: 'periodMonth is required' });
  }

  try {
    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && group.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const existing = await prisma.auction.findFirst({
      where: { groupId, periodMonth, status: 'OPEN' },
    });
    if (existing) {
      return res.status(400).json({ message: 'Auction already open for this period' });
    }
    const auction = await prisma.auction.create({
      data: {
        tenantId: group.tenantId,
        groupId,
        periodMonth,
        status: 'OPEN',
      },
    });
    return res.status(201).json(auction);
  } catch (error) {
    console.error('Create auction error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getAuction(req, res) {
  const { id } = req.params;
  try {
    const auction = await prisma.auction.findUnique({
      where: { id },
      include: {
        tenant: {
          select: { id: true, name: true },
        },
        group: {
          include: {
            tenant: { select: { id: true, name: true } },
          },
        },
        bids: {
          orderBy: [{ bidAmount: 'desc' }, { createdAt: 'asc' }],
          include: {
            membership: {
              include: {
                tenant: { select: { id: true, name: true } },
                group: { select: { id: true, name: true } },
                user: { select: { id: true, displayName: true } },
              },
            },
          },
        },
        winner: {
          include: {
            membership: {
              include: {
                tenant: { select: { id: true, name: true } },
                group: { select: { id: true, name: true } },
                user: { select: { id: true, displayName: true } },
              },
            },
          },
        },
      },
    });
    if (!auction) {
      return res.status(404).json({ message: 'Auction not found' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && auction.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    return res.json(auction);
  } catch (error) {
    console.error('Get auction error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createBid(req, res) {
  const { id } = req.params;
  const { membershipId, bidAmount } = req.body || {};
  if (!membershipId || typeof bidAmount !== 'number') {
    return res.status(400).json({ message: 'membershipId and bidAmount are required' });
  }
  try {
    const auction = await prisma.auction.findUnique({
      where: { id },
      include: { group: true },
    });
    if (!auction || auction.status !== 'OPEN') {
      return res.status(400).json({ message: 'Auction is not open' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && auction.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const membership = await prisma.membership.findUnique({
      where: { id: membershipId },
    });
    if (!membership || membership.groupId !== auction.groupId) {
      return res.status(400).json({ message: 'Invalid membership' });
    }
    if (req.user.role === 'MEMBER' && membership.userId !== req.user.id) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const bid = await prisma.bid.create({
      data: {
        tenantId: auction.tenantId,
        auctionId: id,
        membershipId,
        bidAmount,
      },
      include: {
        membership: { include: { user: { select: { id: true, displayName: true } } } },
      },
    });
    try {
      const io = getSocket();
      io.to(`auction:${id}`).emit('bid:created', {
        auctionId: id,
        bid,
      });
    } catch (socketError) {
      console.warn('Socket emit failed', socketError.message);
    }
    return res.status(201).json(bid);
  } catch (error) {
    console.error('Create bid error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function closeAuction(req, res) {
  const { id } = req.params;
  try {
    const auction = await prisma.auction.findUnique({
      where: { id },
      include: {
        bids: true,
        group: true,
      },
    });
    if (!auction) {
      return res.status(404).json({ message: 'Auction not found' });
    }
    if (auction.status !== 'OPEN') {
      return res.status(400).json({ message: 'Auction already closed' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && auction.tenantId !== req.user.tenantId) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    if (!auction.bids.length) {
      return res.status(400).json({ message: 'No bids to close' });
    }
    const winnerBid = auction.bids.sort((a, b) => {
      if (b.bidAmount === a.bidAmount) {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      return b.bidAmount - a.bidAmount;
    })[0];
    const winner = await prisma.winner.upsert({
      where: { auctionId: id },
      update: {
        membershipId: winnerBid.membershipId,
        interestAmount: winnerBid.bidAmount,
      },
      create: {
        tenantId: auction.tenantId,
        auctionId: id,
        membershipId: winnerBid.membershipId,
        winAmount: auction.group.chitAmount,
        interestAmount: winnerBid.bidAmount,
        payoutMonth: auction.periodMonth,
      },
    });
    await prisma.auction.update({
      where: { id },
      data: { status: 'CLOSED', closedAt: new Date() },
    });
    await prisma.ledgerEntry.createMany({
      data: [
        {
          tenantId: auction.tenantId,
          groupId: auction.groupId,
          membershipId: winnerBid.membershipId,
          type: 'PAYOUT',
          amount: auction.group.chitAmount,
          periodMonth: auction.periodMonth,
        },
        {
          tenantId: auction.tenantId,
          groupId: auction.groupId,
          membershipId: winnerBid.membershipId,
          type: 'INTEREST',
          amount: winnerBid.bidAmount,
          periodMonth: auction.periodMonth,
        },
      ],
    });
    try {
      const io = getSocket();
      io.to(`auction:${id}`).emit('auction:closed', { auctionId: id, winner });
    } catch (socketError) {
      console.warn('Socket emit failed', socketError.message);
    }
    return res.json({ winner });
  } catch (error) {
    console.error('Close auction error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listAuctions,
  createAuction,
  getAuction,
  createBid,
  closeAuction,
};
