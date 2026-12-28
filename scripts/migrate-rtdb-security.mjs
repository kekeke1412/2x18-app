#!/usr/bin/env node
/**
 * Offline Firebase RTDB Security Migration Helper for 2X18-app (Wave 1).
 *
 * SAFE BY DESIGN:
 * - Never connects to or writes to live Firebase RTDB directly.
 * - Reads an exported JSON backup (--input) and writes a normalized JSON output (--output)
 *   plus a human-readable summary report (--dry-run default when --output is omitted).
 *
 * Usage:
 *   node scripts/migrate-rtdb-security.mjs --input backup.json --output migrated.json
 *   node scripts/migrate-rtdb-security.mjs --input backup.json --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PUBLIC_FIELDS = new Set([
  'id',
  'uid',
  'fullName',
  'avatarUrl',
  'avatar',
  'role',
  'status',
  'mssv',
  'msv',
  'gender',
  'nickname',
  'stt',
  'registeredAt',
]);

const PRIVATE_FIELDS = new Set([
  'email',
  'mailSchool',
  'mailVnu',
  'phone',
  'phoneFamily',
  'cccd',
  'bank',
  'dob',
  'pob',
  'hometown',
  'permanentAddress',
  'currentAddress',
  'ethnicity',
  'bloodType',
  'joinedYouth',
  'joinedParty',
  'facebook',
  'reason',
  'registeredAt',
]);

function pickFields(obj, allowSet) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (allowSet.has(k) && v !== undefined) out[k] = v;
  }
  return out;
}

function toUidBoolMap(value) {
  const out = {};
  if (!value) return out;
  if (Array.isArray(value)) {
    for (const id of value) {
      if (typeof id === 'string' && id.trim()) out[id] = true;
    }
    return out;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (v === true && k) out[k] = true;
      else if (typeof v === 'string' && v.trim()) out[v] = true;
    }
  }
  return out;
}

export function migrateDatabaseSnapshot(rawInput) {
  const db = structuredClone(rawInput && typeof rawInput === 'object' ? rawInput : {});
  const stats = {
    membersMigrated: 0,
    legacyKeyedMembersReindexed: 0,
    privateDocsMoved: 0,
    voteOptionsNormalized: 0,
    attendanceSessionsNormalized: 0,
    commentsBackfilled: 0,
    smeNormalized: 0,
    vocabTermsBackfilled: 0,
    userVocabReindexed: 0,
  };

  // 1. Split 2x18_members -> 2x18_members (auth/public projection), 2x18_members_public, 2x18_members_private
  const legacyMembers = db['2x18_members'] && typeof db['2x18_members'] === 'object' ? db['2x18_members'] : {};
  const existingPublic = db['2x18_members_public'] && typeof db['2x18_members_public'] === 'object' ? db['2x18_members_public'] : {};
  const existingPrivate = db['2x18_members_private'] && typeof db['2x18_members_private'] === 'object' ? db['2x18_members_private'] : {};

  const nextMembers = {};
  const nextPublic = { ...existingPublic };
  const nextPrivate = { ...existingPrivate };
  const nameToId = new Map();

  for (const [key, rawMember] of Object.entries(legacyMembers)) {
    if (!rawMember || typeof rawMember !== 'object') continue;
    const targetKey = String(rawMember.uid || rawMember.id || key);
    if (targetKey !== key) stats.legacyKeyedMembersReindexed += 1;

    const merged = { ...rawMember, id: rawMember.id || targetKey, uid: rawMember.uid || targetKey };
    const pub = pickFields(merged, PUBLIC_FIELDS);
    if (!pub.role) pub.role = 'member';
    if (!pub.status) pub.status = 'active';
    const priv = pickFields(merged, PRIVATE_FIELDS);

    nextMembers[targetKey] = pub;
    nextPublic[targetKey] = { ...(nextPublic[targetKey] || {}), ...pub };
    if (Object.keys(priv).length) {
      nextPrivate[targetKey] = { ...(nextPrivate[targetKey] || {}), ...priv };
    }
    if (pub.fullName) nameToId.set(pub.fullName, pub.id);
    stats.membersMigrated += 1;
  }

  db['2x18_members'] = nextMembers;
  db['2x18_members_public'] = nextPublic;
  db['2x18_members_private'] = nextPrivate;

  // 2. Move private docs from 2x18_docs -> 2x18_docs_private
  if (db['2x18_docs'] && typeof db['2x18_docs'] === 'object') {
    const privDocs = db['2x18_docs_private'] && typeof db['2x18_docs_private'] === 'object'
      ? { ...db['2x18_docs_private'] }
      : {};
    for (const [sid, subDocs] of Object.entries(db['2x18_docs'])) {
      if (!subDocs || typeof subDocs !== 'object') continue;
      for (const [docKey, doc] of Object.entries(subDocs)) {
        if (doc && doc.private === true) {
          privDocs[sid] = privDocs[sid] || {};
          privDocs[sid][docKey] = doc;
          delete subDocs[docKey];
          stats.privateDocsMoved += 1;
        }
      }
    }
    if (Object.keys(privDocs).length) db['2x18_docs_private'] = privDocs;
  }

  // 3. Normalize 2x18_votes option.votes arrays -> { [uid]: true } maps
  if (db['2x18_votes'] && typeof db['2x18_votes'] === 'object') {
    for (const vote of Object.values(db['2x18_votes'])) {
      if (!vote || typeof vote !== 'object' || !vote.options) continue;
      const options = Array.isArray(vote.options)
        ? Object.fromEntries(vote.options.filter(Boolean).map((o, i) => [o.id || String(i), o]))
        : vote.options;
      for (const opt of Object.values(options)) {
        if (!opt || typeof opt !== 'object') continue;
        opt.votes = toUidBoolMap(opt.votes);
        stats.voteOptionsNormalized += 1;
      }
      vote.options = options;
    }
  }

  // 4. Normalize 2x18_attendance present arrays -> { [uid]: true } maps
  if (db['2x18_attendance'] && typeof db['2x18_attendance'] === 'object') {
    for (const session of Object.values(db['2x18_attendance'])) {
      if (!session || typeof session !== 'object') continue;
      session.present = toUidBoolMap(session.present);
      stats.attendanceSessionsNormalized += 1;
    }
  }

  // 5. Backfill authorId on legacy 2x18_subject_comments if missing
  if (db['2x18_subject_comments'] && typeof db['2x18_subject_comments'] === 'object') {
    for (const comments of Object.values(db['2x18_subject_comments'])) {
      if (!comments || typeof comments !== 'object') continue;
      for (const c of Object.values(comments)) {
        if (c && typeof c === 'object' && !c.authorId) {
          c.authorId = (c.user && nameToId.get(c.user)) || 'legacy';
          stats.commentsBackfilled += 1;
        }
      }
    }
  }

  // 6. Normalize 2x18_sme fullName -> member.id (LOG-13)
  if (db['2x18_sme'] && typeof db['2x18_sme'] === 'object') {
    for (const [sid, owner] of Object.entries(db['2x18_sme'])) {
      if (typeof owner === 'string' && nameToId.has(owner)) {
        db['2x18_sme'][sid] = nameToId.get(owner);
        stats.smeNormalized += 1;
      }
    }
  }

  // 7. Backfill stable term.id in 2x18_vocab and re-key 2x18_user_vocab index -> term.id (LOG-04)
  if (db['2x18_vocab'] && typeof db['2x18_vocab'] === 'object') {
    const indexToTermIdBySet = new Map();
    for (const [setId, vocabSet] of Object.entries(db['2x18_vocab'])) {
      if (!vocabSet || typeof vocabSet !== 'object' || !vocabSet.terms) continue;
      const termsArr = Array.isArray(vocabSet.terms)
        ? vocabSet.terms.filter(Boolean)
        : Object.values(vocabSet.terms).filter(Boolean);
      const map = new Map();
      vocabSet.terms = termsArr.map((term, idx) => {
        const termId = term.id || `term_${setId}_${idx}`;
        if (!term.id) stats.vocabTermsBackfilled += 1;
        map.set(String(idx), termId);
        return { ...term, id: termId };
      });
      indexToTermIdBySet.set(setId, map);
    }

    if (db['2x18_user_vocab'] && typeof db['2x18_user_vocab'] === 'object') {
      for (const userSets of Object.values(db['2x18_user_vocab'])) {
        if (!userSets || typeof userSets !== 'object') continue;
        for (const [setId, setProg] of Object.entries(userSets)) {
          const idxMap = indexToTermIdBySet.get(setId);
          if (!idxMap || !setProg || typeof setProg !== 'object') continue;
          const entries = Array.isArray(setProg)
            ? setProg.map((lv, idx) => [String(idx), lv])
            : Object.entries(setProg);
          const nextProg = {};
          for (const [k, lv] of entries) {
            if (lv == null) continue;
            if (k.startsWith('_')) {
              nextProg[k] = lv;
            } else if (idxMap.has(k)) {
              nextProg[idxMap.get(k)] = lv;
              stats.userVocabReindexed += 1;
            } else {
              nextProg[k] = lv;
            }
          }
          userSets[setId] = nextProg;
        }
      }
    }
  }

  return { data: db, stats };
}

function runCli() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const inputPath = getArg('--input');
  const outputPath = getArg('--output');
  const dryRun = args.includes('--dry-run') || !outputPath;

  if (!inputPath) {
    console.error('Usage: node scripts/migrate-rtdb-security.mjs --input <backup.json> [--output <migrated.json> | --dry-run]');
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(path.resolve(inputPath), 'utf8'));
  const { data, stats } = migrateDatabaseSnapshot(raw);
  console.log('Migration summary:', JSON.stringify(stats, null, 2));

  if (dryRun) {
    console.log('Dry-run mode: no file written. Pass --output <path> to save migrated JSON.');
    return;
  }

  fs.writeFileSync(path.resolve(outputPath), JSON.stringify(data, null, 2), 'utf8');
  console.log(`Migrated snapshot written to ${path.resolve(outputPath)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
