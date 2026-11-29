
/**
 * GREAT DEMON V4.9 — Baileys Group Status receive patch
 * Target: @whiskeysockets/baileys 7.0.0-rc14
 */

const fs = require('node:fs');
const path = require('node:path');

function findPackageRoot(entry) {
  let current = path.dirname(entry);

  while (true) {
    const manifest = path.join(current, 'package.json');

    if (fs.existsSync(manifest)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));

        if (
          pkg.name === '@whiskeysockets/baileys' ||
          pkg.name === 'baileys'
        ) {
          return current;
        }
      } catch {}
    }

    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/messages-recv\.(?:js|mjs|cjs)$/i.test(entry.name)) {
      out.push(full);
    }
  }

  return out;
}

let entry;

try {
  entry = require.resolve('@whiskeysockets/baileys');
} catch (error) {
  console.error(
    '[GREAT DEMON BAILEYS PATCH] Cannot resolve Baileys:',
    error.message
  );
  process.exit(1);
}

const root = findPackageRoot(entry);

if (!root) {
  console.error('[GREAT DEMON BAILEYS PATCH] Cannot locate Baileys package root.');
  process.exit(1);
}

const candidates = walk(root);

if (!candidates.length) {
  console.error('[GREAT DEMON BAILEYS PATCH] messages-recv build file was not found.');
  process.exit(1);
}

const marker = 'GREAT_DEMON_GROUP_STATUS_V2_RECEIVE_PATCH';

const pattern = /(ws\.on\(\s*(['"])CB:message\2\s*,\s*async\s*(?:\(\s*node\s*\)|node)\s*=>\s*\{\s*await\s+processNode\(\s*(['"])message\3\s*,\s*node\s*,\s*(['"])processing message\4\s*,\s*handleMessage\s*\)\s*;?\s*\}\s*\)\s*;?)/;

const addition = `
  // ${marker}
  ws.on('CB:status', async (node) => {
    const statusFrom = node?.attrs?.from || '';

    const hasEncryptedPayload =
      Array.isArray(node?.content) &&
      node.content.some(child => child?.tag === 'enc');

    if (statusFrom.endsWith('@g.us') && hasEncryptedPayload) {
      await processNode(
        'message',
        node,
        'processing group status',
        handleMessage
      );
    } else {
      await sendMessageAck(node).catch(error =>
        logger.error(
          { error },
          'failed to ack non-group status stanza'
        )
      );
    }
  });
`;

let patched = false;

for (const file of candidates) {
  let source = fs.readFileSync(file, 'utf8');

  if (source.includes(marker)) {
    console.log(
      '[GREAT DEMON BAILEYS PATCH] Already applied:',
      path.relative(root, file)
    );
    patched = true;
    break;
  }

  if (!pattern.test(source)) continue;

  source = source.replace(pattern, match => match + addition);
  fs.writeFileSync(file, source, 'utf8');

  console.log(
    '[GREAT DEMON BAILEYS PATCH] Applied:',
    path.relative(root, file)
  );

  patched = true;
  break;
}

if (!patched) {
  console.error(
    '[GREAT DEMON BAILEYS PATCH] Could not match the expected CB:message handler. Deployment stopped.'
  );
  process.exit(1);
}
