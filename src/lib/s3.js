const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const crypto = require('crypto');

const { AWS_REGION, S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, S3_ENDPOINT } = process.env;

const s3Client =
  AWS_REGION && S3_BUCKET
    ? new S3Client({
        region: AWS_REGION,
        endpoint: S3_ENDPOINT || undefined,
        credentials:
          AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY
            ? {
                accessKeyId: AWS_ACCESS_KEY_ID,
                secretAccessKey: AWS_SECRET_ACCESS_KEY,
              }
            : undefined,
      })
    : null;

function ensureClient() {
  if (!s3Client) {
    throw new Error('S3 client not configured. Please set AWS_REGION and S3_BUCKET (and credentials).');
  }
  return s3Client;
}

async function uploadImageToS3(file, folder = 'uploads') {
  if (!file || !file.buffer) throw new Error('No file buffer provided for S3 upload');
  const client = ensureClient();
  const ext = file.originalname && file.originalname.includes('.') ? file.originalname.split('.').pop() : 'bin';
  const key = `${folder}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;

  const putCommand = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype || 'application/octet-stream',
  });

  await client.send(putCommand);
  const url = S3_ENDPOINT
    ? `${S3_ENDPOINT}/${S3_BUCKET}/${key}`
    : `https://${S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com/${key}`;

  return { key, url };
}

module.exports = {
  uploadImageToS3,
};
