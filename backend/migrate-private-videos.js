// Migração manual e segura de vídeos antigos para delivery authenticated.
// Por padrão, executa somente uma simulação. Use --apply após backup do banco.
const crypto = require('crypto');
const pool = require('./config/database');
const cloudinary = require('./config/cloudinary');
const {
  getCloudinaryVideoIdentity,
  createAuthenticatedVideoDeliveryUrl
} = require('./utils/temporary-video-url');

const applyChanges = process.argv.includes('--apply');

async function migratePrivateVideos() {
  const { rows } = await pool.query(
    'SELECT id, video_url FROM videos WHERE video_url IS NOT NULL ORDER BY id'
  );
  let migrated = 0;
  let alreadyProtected = 0;
  let failed = 0;

  console.log(applyChanges
    ? 'MODO APPLY: os arquivos e registros serão alterados.'
    : 'MODO SIMULAÇÃO: nada será alterado. Use --apply para executar.');

  for (const video of rows) {
    let identity;
    try {
      identity = getCloudinaryVideoIdentity(video.video_url);
      if (identity.deliveryType === 'authenticated') {
        alreadyProtected += 1;
        continue;
      }

      const newPublicId = `craque-vision/private-videos/${video.id}-${crypto.randomUUID()}`;
      console.log(`Vídeo ${video.id}: ${identity.deliveryType} -> authenticated (${identity.publicId}).`);
      if (!applyChanges) continue;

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

      try {
        await pool.query('UPDATE videos SET video_url = $1 WHERE id = $2', [protectedUrl, video.id]);
        migrated += 1;
        console.log(`Vídeo ${video.id}: migrado e atualizado no banco.`);
      } catch (databaseError) {
        // Se o banco não aceitar a nova URL, tenta restaurar o asset original.
        try {
          await cloudinary.uploader.rename(
            newPublicId,
            identity.publicId,
            {
              resource_type: 'video',
              type: 'authenticated',
              to_type: identity.deliveryType,
              invalidate: true
            }
          );
        } catch (rollbackError) {
          throw new Error(`Falha ao atualizar o banco e ao restaurar o asset: ${databaseError.message}; rollback: ${rollbackError.message}`);
        }
        throw databaseError;
      }
    } catch (error) {
      failed += 1;
      console.error(`Vídeo ${video.id}: falha - ${error.message}`);
    }
  }

  console.log(JSON.stringify({
    mode: applyChanges ? 'apply' : 'dry-run',
    total: rows.length,
    migrated,
    alreadyProtected,
    pending: applyChanges ? 0 : rows.length - alreadyProtected,
    failed
  }));
  if (failed > 0) process.exitCode = 1;
}

if (require.main === module) {
  migratePrivateVideos()
    .catch(error => {
      console.error('Falha geral na migração de vídeos:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (typeof pool.end === 'function') await pool.end();
    });
}

module.exports = migratePrivateVideos;
