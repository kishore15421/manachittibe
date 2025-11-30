const prisma = require('../db/prisma');

async function uploadPhoto(req, res) {
  const userId = req.params.id;
  const requester = req.user;

  if (!req.file) {
    return res.status(400).json({ message: 'Photo file is required' });
  }

  try {
    const { uploadImageToS3 } = require('../lib/s3');
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isOwner = requester && requester.userId === userId;
    const isAdmin =
      requester &&
      requester.tenantId === targetUser.tenantId &&
      (requester.role === 'OWNER' || requester.role === 'ADMIN');

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const upload = await uploadImageToS3(req.file, 'users/photos');
    const avatarUrl = upload.url;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
      select: { id: true, email: true, avatarUrl: true, tenantId: true, role: true },
    });

    return res.json(updated);
  } catch (error) {
    console.error('Upload photo error', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  uploadPhoto,
};
