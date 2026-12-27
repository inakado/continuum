import { randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { ReviewerMeSchema } from '../../packages/shared/src/contracts/reviewer.ts';
import { downloadSolution, profileName, sha256, uuid } from './client.mjs';
import { cleanupPublished } from './cleanup-reviewed.mjs';
import { publish, publicationStatus, uploadDraft } from './commands.mjs';

const wrongPath = () => new Error('Нужна папка текущего профиля и преподавателя. Получите решение через download.');

// Check existing ancestors before creating a directory or opening any user-supplied file.
async function checkPath(base, path) {
  const parts = relative(base, path).split(sep);
  if (!parts[0] || parts[0] === '..') throw wrongPath();
  let current = base;
  for (const part of parts) {
    current = join(current, part);
    const info = await lstat(current).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!info) return;
    if (info.isSymbolicLink() || (info.isFile() && info.nlink !== 1)) throw wrongPath();
  }
}

export function reviewerWorkspace({ root, profile, origin, apiPrefix, api }) {
  async function ownerDirectory() {
    // Use the very same API client (and key) for identity and the command. No cached owner.
    const { userId } = ReviewerMeSchema.parse(await api('/reviewer/v1/me'));
    const base = await realpath(root);
    const path = join(base, 'data-v2', profileName(profile), sha256(origin + apiPrefix).slice(0, 16), userId);
    await checkPath(base, path);
    return path;
  }

  return {
    async download(solutionId) {
      const id = uuid(solutionId);
      const base = await ownerDirectory();
      const directory = join(base, id, randomUUID());
      await checkPath(base, directory);
      return { manifestPath: await downloadSolution(api, id, directory, origin, apiPrefix) };
    },
    async upload(options) {
      const base = await ownerDirectory();
      const { manifestPath, feedbackPath, pdfPath, operationPath } = options;
      for (const path of [manifestPath, feedbackPath, pdfPath, operationPath]) {
        if (path) await checkPath(base, path);
      }
      return uploadDraft(api, { ...options, origin, apiPrefix });
    },
    async publishSelection(path) {
      const base = await ownerDirectory();
      await checkPath(base, path);
      return publish(api, path, { root: base, origin, apiPrefix });
    },
    async receipt(requestId) {
      const base = await ownerDirectory();
      const publication = await publicationStatus(api, requestId);
      return { ...publication, cleanup: await cleanupPublished({ root: base, origin, apiPrefix, publication }) };
    },
  };
}
