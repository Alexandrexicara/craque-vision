const cloudinary = require('../config/cloudinary');

function getCloudinaryVideoIdentity(deliveryUrl) {
  if (!deliveryUrl) throw new Error('Endereço do vídeo não informado.');
  let parsed;
  try { parsed = new URL(deliveryUrl); } catch { throw new Error('Endereço do vídeo inválido.'); }
  if (parsed.protocol !== 'https:' || !/(^|\.)cloudinary\.com$/i.test(parsed.hostname)) {
    throw new Error('Este vídeo não está armazenado em uma origem privada compatível.');
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  const videoIndex = parts.indexOf('video');
  if (videoIndex < 0) throw new Error('Não foi possível identificar o vídeo no Cloudinary.');

  const deliveryType = parts[videoIndex + 1];
  if (!['upload', 'authenticated', 'private'].includes(deliveryType)) {
    throw new Error('Este vídeo antigo ainda não está protegido como mídia autenticada.');
  }

  let assetParts = parts.slice(videoIndex + 2);
  assetParts = assetParts.filter((part, index) => !(index === 0 && /^s--[^/]+--$/.test(part)));
  assetParts = assetParts.filter((part, index) => !(index === 0 && /^v\d+$/.test(part)));
  if (!assetParts.length) throw new Error('Identificador do vídeo não encontrado.');

  const filename = assetParts.pop();
  const extension = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
  const basename = extension ? filename.slice(0, -(extension.length + 1)) : filename;
  const publicId = [...assetParts, basename].filter(Boolean).join('/');
  if (!publicId || !extension) throw new Error('Formato ou identificador do vídeo inválido.');
  return { publicId, format: extension, deliveryType };
}

function createAuthenticatedVideoDeliveryUrl(asset) {
  if (!asset?.public_id || !asset?.format || !asset?.version) {
    throw new Error('Dados do arquivo de vídeo inválidos.');
  }
  return cloudinary.url(asset.public_id, {
    resource_type: 'video',
    type: 'authenticated',
    version: asset.version,
    format: asset.format,
    secure: true,
    sign_url: true
  });
}

async function generateTemporaryVideoUrl(deliveryUrl) {
  const { publicId, format, deliveryType } = getCloudinaryVideoIdentity(deliveryUrl);
  if (deliveryType === 'upload') throw new Error('Este vídeo antigo ainda está público e precisa passar pela migração de privacidade.');
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: 'video',
    type: deliveryType,
    expires_at: expiresAt,
    attachment: false
  });
}

module.exports = { generateTemporaryVideoUrl, getCloudinaryVideoIdentity, createAuthenticatedVideoDeliveryUrl };
