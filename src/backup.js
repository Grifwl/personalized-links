import { copyFile, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT_DIR, loadConfig, runCli } from './config.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * Copies every new or modified file of a folder into another one.
 *
 * Files deleted from the source are kept in the backup on purpose: a backup
 * that mirrors deletions does not protect against deleting by mistake.
 * Unchanged files are skipped so that sync clients do not upload them again.
 *
 * @param {string} sourceDir Folder to back up.
 * @param {string} backupDir Destination. It is created if needed, but its
 *   parent must exist: if a synced drive is not mounted, creating the full
 *   path would "back up" to a place that nobody syncs.
 * @returns {Promise<string[]>} Relative paths of the copied files.
 */
export async function backup(sourceDir, backupDir) {
  await stat(path.dirname(backupDir));
  const copied = [];
  const entries = await readdir(sourceDir, { recursive: true, withFileTypes: true });
  for (const entry of entries.filter((item) => item.isFile())) {
    const source = path.join(entry.parentPath, entry.name);
    const file = path.relative(sourceDir, source);
    const target = path.join(backupDir, file);
    const previous = await readFile(target).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (previous?.equals(await readFile(source))) continue;
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
    copied.push(file);
  }
  return copied;
}

/**
 * Backs the owner's content up to the folder set as BACKUP_DIR in .env.
 *
 * Failing to do so is reported but is not an error: the drive being offline
 * should not prevent anybody from publishing their page.
 */
export async function runBackup() {
  try {
    process.loadEnvFile(path.join(ROOT, '.env'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const target = process.env.BACKUP_DIR;
  if (!target) {
    console.log('Backup skipped: BACKUP_DIR is not set in .env');
    return;
  }
  try {
    const copied = await backup(path.join(ROOT, CONTENT_DIR), path.resolve(ROOT, target));
    console.log(copied.length
      ? `Backed up to ${target}: ${copied.join(', ')}`
      : `Backup already up to date in ${target}`);
  } catch (error) {
    console.warn(`WARNING: content was NOT backed up to ${target}: ${error.message}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runCli(async () => {
    // Refuse to replace a good backup with a broken links.json.
    await loadConfig(path.join(ROOT, CONTENT_DIR));
    await runBackup();
  });
}
