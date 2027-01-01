// Compress image before upload to prevent hanging on large files
function compressImage(file, maxWidth, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = function(e) {
      const img = new Image();
      img.onload = function() {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        if (width > maxWidth) {
          const ratio = maxWidth / width;
          width = maxWidth;
          height = Math.round(height * ratio);
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        canvas.toBlob(function(blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Compression failed'));
          }
        }, 'image/jpeg', quality);
      };
      img.onerror = function() { reject(new Error('Image load failed')); };
      img.src = e.target.result;
    };
    reader.onerror = function() { reject(new Error('File read failed')); };
    reader.readAsDataURL(file);
  });
}

// Convert file to base64 (for Gemini Vision alt text)
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = function(e) {
      const result = e.target.result;
      const commaIndex = result.indexOf(',');
      resolve({
        base64: result.substring(commaIndex + 1),
        mimeType: file.type || 'image/jpeg'
      });
    };
    reader.onerror = function() { reject(new Error('File read failed')); };
    reader.readAsDataURL(file);
  });
}

// Parse legacy Storage path into dedicated kedirectory-images upload metadata
function parseImageUploadMeta(storagePath) {
  const parts = String(storagePath || '').split('/').filter(Boolean);
  if (parts[0] === 'directories' && parts.length >= 4) {
    return { directoryId: parts[1], listingId: parts[2], businessId: null, category: 'cover' };
  }
  if (parts[0] === 'directories' && parts.length >= 2) {
    return { directoryId: parts[1], listingId: 'hero', businessId: null, category: 'hero' };
  }
  if (parts[0] === 'businesses' && parts.length >= 2) {
    return { directoryId: '__business__', listingId: null, businessId: parts[1], category: 'hero' };
  }
  if (parts[0] === 'business-galleries') {
    return { directoryId: '__business__', listingId: null, businessId: 'gallery', category: 'gallery' };
  }
  return { directoryId: '__business__', listingId: null, businessId: 'admin-upload', category: 'photo' };
}

// Upload via uploadGalleryPhotoToImages (1400px WebP -> kedirectory-images bucket)
async function uploadImage(file, storagePath) {
  const compressedBlob = await compressImage(file, 1400, 0.86);
  const payload = await fileToBase64(compressedBlob);
  const meta = parseImageUploadMeta(storagePath);
  const fn = (typeof functions !== "undefined" && functions) ? functions.httpsCallable('uploadGalleryPhotoToImages') : firebase.functions().httpsCallable('uploadGalleryPhotoToImages');
  const res = await fn({
    directoryId: meta.directoryId,
    listingId: meta.listingId,
    businessId: meta.businessId,
    category: meta.category,
    imageBase64: payload.base64,
    businessName: meta.businessId || meta.listingId || meta.directoryId || "Admin Upload",
    niche: "Kenya Business"
  });
  if (!res || !res.data || !res.data.url) {
    throw new Error("Image upload failed — no URL returned.");
  }
  return res.data.url;
}

function showProcessingIndicator(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '<div class="processing-indicator"><div class="spinner"></div><span>Compressing & Uploading...</span></div>';
}

function showImagePreview(containerId, url, alt) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '<img src="' + url + '" alt="' + (alt || '') + '" class="image-preview">';
}

function showUploadError(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '<p class="error-message">Upload failed. Try again.</p>';
}

function uploadAnyImage(file, fullPath, previewId) {
  showProcessingIndicator(previewId);
  return uploadImage(file, fullPath).then(url => {
    showImagePreview(previewId, url, '');
    return url;
  }).catch(error => {
    showUploadError(previewId);
    throw error;
  });
}

function uploadHeroImage(file, directorySlug, docRef) {
  return uploadAnyImage(file, 'directories/' + directorySlug + '/hero.' + file.name.split('.').pop(), 'heroPreview');
}

function uploadThumbnailImage(file, directorySlug, listingSlug, listingId) {
  return uploadAnyImage(file, 'directories/' + directorySlug + '/' + listingSlug + '/thumbnail.' + file.name.split('.').pop(), 'thumbnailPreview');
}

function uploadBusinessHero(file, businessSlug) {
  return uploadAnyImage(file, 'businesses/' + businessSlug + '/hero.' + file.name.split('.').pop(), 'heroPreview');
}

function uploadHero(file, pathPrefix) {
  return uploadAnyImage(file, pathPrefix + '/hero.' + file.name.split('.').pop(), 'heroPreview');
}

function uploadThumbnail(file, directorySlug, listingSlug) {
  return uploadAnyImage(file, 'directories/' + directorySlug + '/' + listingSlug + '/thumbnail.' + file.name.split('.').pop(), 'thumbnailPreview');
}