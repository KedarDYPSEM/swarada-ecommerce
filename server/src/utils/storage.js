const path = require('path');
const fs = require('fs');

/**
 * Dynamically resolves the Hostinger domain root or project root.
 * On Hostinger: /home/u739095470/domains/swaradasareecenter.in
 * On local / VPS: project root
 */
function getDomainRootDir() {
  const norm = __dirname.replace(/\\/g, '/');
  if (norm.includes('/hbuilds/')) {
    return norm.split('/hbuilds/')[0];
  }
  let curr = __dirname;
  for (let i = 0; i < 10; i++) {
    if (
      fs.existsSync(path.join(curr, 'hbuilds')) ||
      fs.existsSync(path.join(curr, 'public_html'))
    ) {
      return curr;
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return null;
}

const domainRoot = getDomainRootDir();

// 1. Primary persistent directory:
// On Hostinger, domainRoot exists. Use domainRoot/shared_uploads so it never gets deleted across git deployments.
// On local/dev, fallback to server/uploads.
const PERSISTENT_UPLOAD_DIR = domainRoot
  ? path.join(domainRoot, 'shared_uploads')
  : path.join(__dirname, '../../uploads');

// 2. Public HTML uploads mirror (for LiteSpeed direct static web serving)
const PUBLIC_HTML_UPLOAD_DIR = domainRoot
  ? path.join(domainRoot, 'public_html', 'uploads')
  : null;

// 3. Local version uploads folder (inside current version)
const LOCAL_VERSION_UPLOADS = path.join(__dirname, '../../uploads');

// Ensure directories exist
try {
  if (!fs.existsSync(PERSISTENT_UPLOAD_DIR)) {
    fs.mkdirSync(PERSISTENT_UPLOAD_DIR, { recursive: true });
  }
  fs.chmodSync(PERSISTENT_UPLOAD_DIR, 0o777);
} catch (e) {}

if (PUBLIC_HTML_UPLOAD_DIR) {
  try {
    if (!fs.existsSync(PUBLIC_HTML_UPLOAD_DIR)) {
      fs.mkdirSync(PUBLIC_HTML_UPLOAD_DIR, { recursive: true });
    }
    fs.chmodSync(PUBLIC_HTML_UPLOAD_DIR, 0o777);
  } catch (e) {}
}

try {
  if (!fs.existsSync(LOCAL_VERSION_UPLOADS)) {
    fs.mkdirSync(LOCAL_VERSION_UPLOADS, { recursive: true });
  }
} catch (e) {}

/**
 * Scans previous Hostinger version directories and restores any existing uploaded files
 * into the persistent storage directory and public_html.
 */
function restorePreviousUploads() {
  if (!domainRoot) return;

  const versionsDir = path.join(domainRoot, 'hbuilds', 'versions');
  if (!fs.existsSync(versionsDir)) return;

  try {
    const versionFolders = fs.readdirSync(versionsDir);
    let restoredCount = 0;

    for (const vFolder of versionFolders) {
      const candidatePaths = [
        path.join(versionsDir, vFolder, 'nodejs', 'uploads'),
        path.join(versionsDir, vFolder, 'nodejs', 'server', 'uploads'),
        path.join(versionsDir, vFolder, 'uploads'),
        path.join(versionsDir, vFolder, 'server', 'uploads'),
      ];

      for (const cPath of candidatePaths) {
        if (!fs.existsSync(cPath)) continue;

        try {
          const files = fs.readdirSync(cPath);
          for (const f of files) {
            const src = path.join(cPath, f);
            try {
              const stat = fs.statSync(src);
              if (!stat.isFile()) continue;

              const destPersistent = path.join(PERSISTENT_UPLOAD_DIR, f);
              if (!fs.existsSync(destPersistent)) {
                fs.copyFileSync(src, destPersistent);
                restoredCount++;
              }

              if (PUBLIC_HTML_UPLOAD_DIR) {
                const destPublic = path.join(PUBLIC_HTML_UPLOAD_DIR, f);
                if (!fs.existsSync(destPublic)) {
                  try { fs.copyFileSync(src, destPublic); } catch (e) {}
                }
              }

              const destLocal = path.join(LOCAL_VERSION_UPLOADS, f);
              if (!fs.existsSync(destLocal)) {
                try { fs.copyFileSync(src, destLocal); } catch (e) {}
              }
            } catch (fileErr) {}
          }
        } catch (dirErr) {}
      }
    }

    if (restoredCount > 0) {
      console.log(`📦 [Storage] Successfully recovered ${restoredCount} uploaded files from previous deployments.`);
    }
  } catch (err) {
    console.warn('⚠️ [Storage] Could not complete previous uploads recovery:', err.message);
  }
}

/**
 * Saves a file to persistent storage, mirroring to public_html and local folder.
 */
function saveUploadFile(filename, sourcePath) {
  const destPersistent = path.join(PERSISTENT_UPLOAD_DIR, filename);
  if (sourcePath !== destPersistent && fs.existsSync(sourcePath)) {
    try { fs.copyFileSync(sourcePath, destPersistent); } catch (e) {}
  }

  if (PUBLIC_HTML_UPLOAD_DIR && fs.existsSync(sourcePath)) {
    try {
      fs.copyFileSync(sourcePath, path.join(PUBLIC_HTML_UPLOAD_DIR, filename));
    } catch (e) {}
  }

  const destLocal = path.join(LOCAL_VERSION_UPLOADS, filename);
  if (sourcePath !== destLocal && fs.existsSync(sourcePath)) {
    try { fs.copyFileSync(sourcePath, destLocal); } catch (e) {}
  }
}

/**
 * Searches all possible locations for an uploaded file by name
 */
function findUploadedFile(filename) {
  const clean = path.basename(filename);
  const candidates = [
    path.join(PERSISTENT_UPLOAD_DIR, clean),
    PUBLIC_HTML_UPLOAD_DIR ? path.join(PUBLIC_HTML_UPLOAD_DIR, clean) : null,
    path.join(LOCAL_VERSION_UPLOADS, clean),
    path.join(__dirname, '../../../uploads', clean),
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  // Deep search in Hostinger hbuilds/versions
  if (domainRoot) {
    const versionsDir = path.join(domainRoot, 'hbuilds', 'versions');
    if (fs.existsSync(versionsDir)) {
      try {
        const vFolders = fs.readdirSync(versionsDir);
        for (const vf of vFolders) {
          const vPaths = [
            path.join(versionsDir, vf, 'nodejs', 'uploads', clean),
            path.join(versionsDir, vf, 'nodejs', 'server', 'uploads', clean),
            path.join(versionsDir, vf, 'uploads', clean),
            path.join(versionsDir, vf, 'server', 'uploads', clean),
          ];
          for (const vp of vPaths) {
            if (fs.existsSync(vp)) {
              // Cache to persistent directory
              try { fs.copyFileSync(vp, path.join(PERSISTENT_UPLOAD_DIR, clean)); } catch (e) {}
              return vp;
            }
          }
        }
      } catch (e) {}
    }
  }

  return null;
}

/**
 * Safely deletes an uploaded file (/uploads/<filename>) across storage directories.
 * Never deletes outside upload directories. Returns { deletedFiles, freedBytes }.
 */
function deleteUploadFile(fileUrlOrName) {
  if (!fileUrlOrName || typeof fileUrlOrName !== 'string') {
    return { deletedFiles: 0, freedBytes: 0 };
  }
  const cleanUrl = fileUrlOrName.split('?')[0].trim();
  const base = path.basename(cleanUrl);
  if (!base || base === '.' || base === '..') {
    return { deletedFiles: 0, freedBytes: 0 };
  }
  // Extra guard: only allow deleting files that were inside /uploads/ or named swarada_*
  if (!cleanUrl.includes('/uploads/') && !base.startsWith('swarada_')) {
    return { deletedFiles: 0, freedBytes: 0 };
  }

  const dirs = [
    PERSISTENT_UPLOAD_DIR,
    PUBLIC_HTML_UPLOAD_DIR,
    LOCAL_VERSION_UPLOADS,
    path.join(__dirname, '../../../uploads'),
  ].filter(Boolean);

  let deletedFiles = 0;
  let freedBytes = 0;
  const seen = new Set();

  for (const dir of dirs) {
    const target = path.resolve(dir, base);
    if (seen.has(target)) continue;
    seen.add(target);
    try {
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        freedBytes += fs.statSync(target).size || 0;
        fs.unlinkSync(target);
        deletedFiles++;
      }
    } catch (e) {
      // Best-effort cleanup
    }
  }

  return { deletedFiles, freedBytes };
}

module.exports = {
  domainRoot,
  PERSISTENT_UPLOAD_DIR,
  PUBLIC_HTML_UPLOAD_DIR,
  LOCAL_VERSION_UPLOADS,
  restorePreviousUploads,
  saveUploadFile,
  findUploadedFile,
  deleteUploadFile,
};
