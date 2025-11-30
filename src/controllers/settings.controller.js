const prisma = require('../db/prisma');

// -------- Payment Statuses
async function listPaymentStatuses(_req, res) {
  try {
    const statuses = await prisma.paymentStatus.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return res.json(statuses);
  } catch (error) {
    console.error('List payment statuses error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createPaymentStatus(req, res) {
  const { name, code, description, isDefault } = req.body || {};
  if (!name || !code) {
    return res.status(400).json({ message: 'name and code are required' });
  }
  try {
    let created;
    if (isDefault === true || isDefault === 'true') {
      const [, status] = await prisma.$transaction([
        prisma.paymentStatus.updateMany({ data: { isDefault: false } }),
        prisma.paymentStatus.create({
          data: {
            name,
            code,
            description: description || null,
            isDefault: true,
          },
        }),
      ]);
      created = status;
    } else {
      created = await prisma.paymentStatus.create({
        data: {
          name,
          code,
          description: description || null,
          isDefault: false,
        },
      });
    }
    return res.status(201).json(created);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Payment status name and code must be unique' });
    }
    console.error('Create payment status error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updatePaymentStatus(req, res) {
  const { id } = req.params;
  const { name, code, description, isDefault } = req.body || {};
  if (name === undefined && code === undefined && description === undefined && isDefault === undefined) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const existing = await prisma.paymentStatus.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ message: 'Payment status not found' });

    const data = {
      ...(name !== undefined ? { name } : {}),
      ...(code !== undefined ? { code } : {}),
      ...(description !== undefined ? { description: description || null } : {}),
    };

    const isDefaultFlag = isDefault === true || isDefault === 'true';
    let updated;
    if (isDefault !== undefined && isDefaultFlag) {
      const [, status] = await prisma.$transaction([
        prisma.paymentStatus.updateMany({ where: { NOT: { id } }, data: { isDefault: false } }),
        prisma.paymentStatus.update({ where: { id }, data: { ...data, isDefault: true } }),
      ]);
      updated = status;
    } else if (isDefault !== undefined && !isDefaultFlag) {
      updated = await prisma.paymentStatus.update({
        where: { id },
        data: { ...data, isDefault: false },
      });
    } else {
      updated = await prisma.paymentStatus.update({
        where: { id },
        data,
      });
    }
    return res.json(updated);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Payment status name and code must be unique' });
    }
    console.error('Update payment status error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deletePaymentStatus(req, res) {
  const { id } = req.params;
  try {
    await prisma.paymentStatus.delete({ where: { id } });
    return res.json({ message: 'Payment status deleted' });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ message: 'Payment status not found' });
    }
    console.error('Delete payment status error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// -------- States
async function listStates(_req, res) {
  try {
    const states = await prisma.state.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { districts: true } },
      },
    });
    return res.json(states);
  } catch (error) {
    console.error('List states error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createState(req, res) {
  const { name, code } = req.body || {};
  if (!name || !code) {
    return res.status(400).json({ message: 'name and code are required' });
  }
  try {
    const state = await prisma.state.create({
      data: { name, code },
    });
    return res.status(201).json(state);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'State code must be unique' });
    }
    console.error('Create state error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateState(req, res) {
  const { id } = req.params;
  const { name, code } = req.body || {};
  if (!name && !code) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const state = await prisma.state.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(code !== undefined ? { code } : {}),
      },
    });
    return res.json(state);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'State code must be unique' });
    }
    console.error('Update state error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteState(req, res) {
  const { id } = req.params;
  try {
    const districtCount = await prisma.district.count({ where: { stateId: id } });
    if (districtCount > 0) {
      return res
        .status(400)
        .json({ message: 'Cannot delete state with existing districts' });
    }
    await prisma.state.delete({ where: { id } });
    return res.json({ message: 'State deleted' });
  } catch (error) {
    console.error('Delete state error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// -------- Districts
async function listDistricts(req, res) {
  const { stateId } = req.query;
  try {
    const districts = await prisma.district.findMany({
      where: stateId ? { stateId } : undefined,
      orderBy: { name: 'asc' },
      include: {
        state: true,
        _count: { select: { pincodes: true } },
      },
    });
    return res.json(districts);
  } catch (error) {
    console.error('List districts error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createDistrict(req, res) {
  const { name, code, stateId } = req.body || {};
  if (!name || !stateId) {
    return res.status(400).json({ message: 'name and stateId are required' });
  }
  try {
    const district = await prisma.district.create({
      data: {
        name,
        code: code || null,
        stateId,
      },
    });
    return res.status(201).json(district);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid stateId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'District with same name already exists in this state' });
    }
    console.error('Create district error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateDistrict(req, res) {
  const { id } = req.params;
  const { name, code, stateId } = req.body || {};
  if (!name && !code && !stateId) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const district = await prisma.district.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(stateId !== undefined ? { stateId } : {}),
      },
    });
    return res.json(district);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid stateId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'District with same name already exists in this state' });
    }
    console.error('Update district error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteDistrict(req, res) {
  const { id } = req.params;
  try {
    const pincodeCount = await prisma.pincode.count({ where: { districtId: id } });
    if (pincodeCount > 0) {
      return res
        .status(400)
        .json({ message: 'Cannot delete district with existing pincodes' });
    }
    await prisma.district.delete({ where: { id } });
    return res.json({ message: 'District deleted' });
  } catch (error) {
    console.error('Delete district error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// -------- Pincodes
async function listPincodes(req, res) {
  const { districtId, code } = req.query;
  try {
    const pincodes = await prisma.pincode.findMany({
      where: {
        ...(districtId ? { districtId } : {}),
        ...(code ? { code } : {}),
      },
      orderBy: { code: 'asc' },
      include: {
        district: {
          include: { state: true },
        },
        operationalAreas: true,
      },
    });
    return res.json(pincodes);
  } catch (error) {
    console.error('List pincodes error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createPincode(req, res) {
  const { code, districtId } = req.body || {};
  if (!code || !districtId) {
    return res.status(400).json({ message: 'code and districtId are required' });
  }
  try {
    const pincode = await prisma.pincode.create({
      data: { code, districtId },
    });
    return res.status(201).json(pincode);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid districtId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Pincode code must be unique' });
    }
    console.error('Create pincode error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updatePincode(req, res) {
  const { id } = req.params;
  const { code, districtId } = req.body || {};
  if (!code && !districtId) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const pincode = await prisma.pincode.update({
      where: { id },
      data: {
        ...(code !== undefined ? { code } : {}),
        ...(districtId !== undefined ? { districtId } : {}),
      },
    });
    return res.json(pincode);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid districtId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Pincode code must be unique' });
    }
    console.error('Update pincode error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deletePincode(req, res) {
  const { id } = req.params;
  try {
    const opCount = await prisma.operationalArea.count({ where: { pincodeId: id } });
    if (opCount > 0) {
      return res.status(400).json({ message: 'Cannot delete pincode with existing operational areas' });
    }
    await prisma.pincode.delete({ where: { id } });
    return res.json({ message: 'Pincode deleted' });
  } catch (error) {
    console.error('Delete pincode error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// -------- Operational Areas
async function listOperationalAreas(req, res) {
  const { pincodeId } = req.query;
  try {
    const operationalAreas = await prisma.operationalArea.findMany({
      where: pincodeId ? { pincodeId } : undefined,
      orderBy: { name: 'asc' },
      include: {
        pincode: {
          include: {
            district: { include: { state: true } },
          },
        },
      },
    });
    return res.json(operationalAreas);
  } catch (error) {
    console.error('List operational areas error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createOperationalArea(req, res) {
  const { name, code, pincodeId } = req.body || {};
  if (!name || !pincodeId) {
    return res.status(400).json({ message: 'name and pincodeId are required' });
  }
  try {
    const oa = await prisma.operationalArea.create({
      data: { name, code: code || null, pincodeId },
    });
    return res.status(201).json(oa);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid pincodeId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Operational area already exists for this pincode' });
    }
    console.error('Create operational area error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateOperationalArea(req, res) {
  const { id } = req.params;
  const { name, code, pincodeId } = req.body || {};
  if (name === undefined && code === undefined && pincodeId === undefined) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const oa = await prisma.operationalArea.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(pincodeId !== undefined ? { pincodeId } : {}),
      },
    });
    return res.json(oa);
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid pincodeId' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Operational area already exists for this pincode' });
    }
    console.error('Update operational area error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteOperationalArea(req, res) {
  const { id } = req.params;
  try {
    await prisma.operationalArea.delete({ where: { id } });
    return res.json({ message: 'Operational area deleted' });
  } catch (error) {
    console.error('Delete operational area error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// -------- Subscriptions (settings)
async function listSubscriptions(_req, res) {
  try {
    const subs = await prisma.subscription.findMany({
      orderBy: { tenantId: 'asc' },
    });
    return res.json(subs);
  } catch (error) {
    console.error('List subscriptions error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createSubscription(req, res) {
  const {
    tenantId,
    planCode,
    status,
    startedAt,
    expiresAt,
    upToGroups,
    upToMembers,
    subscriptionAmount,
    perMemberAmount,
    externalCustomerId,
    externalSubscriptionId,
    popular,
  } = req.body || {};
  if (
    !planCode ||
    !status ||
    !startedAt ||
    upToGroups === undefined ||
    upToMembers === undefined ||
    subscriptionAmount === undefined
  ) {
    return res.status(400).json({
      message:
        'tenantId, planCode, status, startedAt, upToGroups, upToMembers, subscriptionAmount are required',
    });
  }
  try {
    const sub = await prisma.subscription.create({
      data: {
        ...(tenantId ? { tenantId } : {}),
        planCode,
        status,
        startedAt: new Date(startedAt),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        upToGroups: Number(upToGroups),
        upToMembers: Number(upToMembers),
        subscriptionAmount: Number(subscriptionAmount),
        perMemberAmount: perMemberAmount !== undefined ? Number(perMemberAmount) : null,
        externalCustomerId: externalCustomerId || null,
        externalSubscriptionId: externalSubscriptionId || null,
        popular: popular === true || popular === 'true',
      },
    });
    return res.status(201).json(sub);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Subscription already exists for this tenant' });
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ message: 'Invalid tenantId' });
    }
    console.error('Create subscription error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateSubscription(req, res) {
  const { id } = req.params;
  const {
    planCode,
    status,
    startedAt,
    expiresAt,
    upToGroups,
    upToMembers,
    subscriptionAmount,
    perMemberAmount,
    externalCustomerId,
    externalSubscriptionId,
  } = req.body || {};
  if (
    planCode === undefined &&
    status === undefined &&
    startedAt === undefined &&
    expiresAt === undefined &&
    upToGroups === undefined &&
    upToMembers === undefined &&
    subscriptionAmount === undefined &&
    perMemberAmount === undefined &&
    externalCustomerId === undefined &&
    externalSubscriptionId === undefined
  ) {
    return res.status(400).json({ message: 'No fields to update' });
  }
  try {
    const sub = await prisma.subscription.update({
      where: { id },
      data: {
        ...(planCode !== undefined ? { planCode } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(startedAt !== undefined ? { startedAt: new Date(startedAt) } : {}),
        ...(expiresAt !== undefined ? { expiresAt: expiresAt ? new Date(expiresAt) : null } : {}),
        ...(upToGroups !== undefined ? { upToGroups: upToGroups === null ? null : Number(upToGroups) } : {}),
        ...(upToMembers !== undefined ? { upToMembers: upToMembers === null ? null : Number(upToMembers) } : {}),
        ...(subscriptionAmount !== undefined
          ? { subscriptionAmount: subscriptionAmount === null ? null : Number(subscriptionAmount) }
          : {}),
        ...(perMemberAmount !== undefined
          ? { perMemberAmount: perMemberAmount === null ? null : Number(perMemberAmount) }
          : {}),
        ...(externalCustomerId !== undefined ? { externalCustomerId } : {}),
        ...(externalSubscriptionId !== undefined ? { externalSubscriptionId } : {}),
      },
    });
    return res.json(sub);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Subscription already exists for this tenant' });
    }
    console.error('Update subscription error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function deleteSubscription(req, res) {
  const { id } = req.params;
  try {
    await prisma.subscription.delete({ where: { id } });
    return res.json({ message: 'Subscription deleted' });
  } catch (error) {
    console.error('Delete subscription error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listStates,
  createState,
  updateState,
  deleteState,
  listDistricts,
  createDistrict,
  updateDistrict,
  deleteDistrict,
  listPincodes,
  createPincode,
  updatePincode,
  deletePincode,
  listOperationalAreas,
  createOperationalArea,
  updateOperationalArea,
  deleteOperationalArea,
  listSubscriptions,
  createSubscription,
  updateSubscription,
  deleteSubscription,
  listPaymentStatuses,
  createPaymentStatus,
  updatePaymentStatus,
  deletePaymentStatus,
};
