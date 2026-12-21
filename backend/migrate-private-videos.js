// Execute manualmente, após backup do banco, para remover URLs públicas antigas.
// Não é chamado automaticamente na inicialização do servidor.
const crypto = require('crypto');
const pool = require('./config/database');
const cloudinary = require('./config/cloudinary');
const {
  getCloudinaryVideoIdentity,
  createAuthenticatedVideoDeliveryUrl
} = require('./utils/temporary-video-url');

async function migratePrivateVideos() {
  const { rows } = await pool.query(
    'SELECT id, video_url FROM videos WHERE video_url IS NOT NULL ORDER BY id'
  );
  let migrated = 0;
  let alreadyProtected = 0;
  let skipped = 0;
  let failed = 0;

  for (const video of rows) {
    try {
      const identity = getCloudinaryVideoIdentity(video.video_url);
      if (identity.deliveryType === 'authenticated') {
        alreadyProtected += 1;
        continue;
      }

      const newPublicId = `craque-vision/private-videos/${video.id}-${crypto.randomUUID()}`;
      const renamed = await cloudinary.uploader.rename(
        identity.publicId,
        newPublicId,
        {
          resource_type: 'video',
          type: identity.deliveryType,
          to_type: 'authenticated',
          invalidate: true
        }
      );

      const protectedUrl = createAuthenticatedVideoDeliveryUrl({
        public_id: newPublicId,
        format: renamed.format || identity.format,
        version: renamed.version
      });

      await pool.query('UPDATE videos SET video_url = $1 WHERE id = $2', [protectedUrl, video.id]);
      migrated += 1;
      console.log(`Vídeo ${video.id}: migrado para authenticated.`);
    } catch (error) {
      failed += 1;
      console.error(`Vídeo ${video.id}: falha na migração - ${error.message}`);
    }
  }

  console.log(JSON.stringify({ total: rows.length, migrated, alreadyProtected, skipped, failed }));
  if (failed > 0) process.exitCode = 1;
}

migratePrivateVideos()
  .catch(error => {
    console.error('Falha geral na migração de vídeos:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (typeof pool.end === 'function') await pool.end();
  });
