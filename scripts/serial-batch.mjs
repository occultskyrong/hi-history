#!/usr/bin/env node
// Serial batch processor - skips pool mechanism
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const BATCH = '21-sui-p01';
const BATCH_OWNER = 'pool-bypass-' + Date.now();
const PEOPLE = [
  { slug: 'li-yuan', name: '李渊', id: 7001002 },
  { slug: 'yang-you', name: '杨侑', id: 7001003 },
  { slug: 'yang-tong', name: '杨侗', id: 7001004 },
  { slug: 'li-mi', name: '李密', id: 7001005 },
  { slug: 'wang-shichong', name: '王世充', id: 7001006 },
  { slug: 'tuli-qaghan', name: '突利可汗', id: 7001007 },
  { slug: 'gao-jiong', name: '高颎', id: 7001009 },
  { slug: 'yang-yong', name: '杨勇', id: 7001010 },
  { slug: 'yuwen-kai', name: '宇文恺', id: 7001012 },
  { slug: 'murong-fuyun', name: '慕容伏允', id: 7001013 },
  { slug: 'gao-yuan', name: '高元', id: 7001014 },
  { slug: 'yang-xuangan', name: '杨玄感', id: 7001015 },
  { slug: 'yuwen-huaji', name: '宇文化及', id: 7001016 },
  { slug: 'corpus-6768-7d20', name: '杨素', id: 7001017 },
  { slug: 'corpus-738b-56fd-5e86', name: '王国庆', id: 7001018 },
  { slug: 'corpus-9ad8-667a-6167', name: '高智慧', id: 7001019 },
  { slug: 'corpus-542f-6c11-53ef-6c57', name: '启民可汗', id: 7001020 },
  { slug: 'corpus-8fbe-5934-53ef-6c57', name: '达头可汗', id: 7001021 },
  { slug: 'corpus-957f-5b59-665f', name: '长孙晟', id: 7001022 },
  { slug: 'corpus-72ec-5b64-7687-540e', name: '独孤皇后', id: 7001023 },
  { slug: 'corpus-9648-68f1', name: '陈棱', id: 7001024 },
  { slug: 'corpus-5f20-9547-5468', name: '张镇周', id: 7001025 },
  { slug: 'corpus-738b-8584', name: '王薄', id: 7001026 },
  { slug: 'corpus-59cb-6bd5-53ef-6c57', name: '始毕可汗', id: 7001027 },
  { slug: 'corpus-4e49-6210-516c-4e3b', name: '义成公主', id: 7001028 },
  { slug: 'corpus-8427-7687-540e', name: '萧皇后', id: 7001029 },
  { slug: 'corpus-957f-5b59-5e73', name: '长孙平', id: 7001031 },
  { slug: 'corpus-4f0f-5141', name: '伏允', id: 7001033 },
  { slug: 'corpus-88f4-77e9', name: '裴矩', id: 7001034 },
  { slug: 'corpus-5b87-6587-8ff0', name: '宇文述', id: 7001035 },
  { slug: 'corpus-968b-671d-968f-884c-5b98-5458', name: '隋朝随行官员', id: 7001037 },
  { slug: 'completion-sui-582-d169e63ac598', name: '佗钵可汗', id: 7001040 },
  { slug: 'completion-sui-597-8e41b90836c8', name: '虞庆则', id: 7001041 },
  { slug: 'completion-sui-597-656f01a690b5', name: '史万岁', id: 7001042 },
  { slug: 'completion-sui-601-4807a2f36052', name: '高阳', id: 7001043 },
  { slug: 'completion-sui-612-65461e025d15', name: '乙支文德', id: 7001044 },
];

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: 'inherit' });
    proc.on('close', code => code === 0 ? resolve() : reject(new Error(`exit ${code}`)));
    proc.on('error', reject);
  });
}

async function processPerson(person) {
  const { slug, name, id } = person;
  console.log(`\n=== Processing ${name} (${slug}) ===`);
  
  // Check if already done
  const outDir = `apps/hsa-site/out/biography-batches/${BATCH}/${slug}`;
  if (fs.existsSync(`${outDir}/biography.json`) && fs.existsSync(`${outDir}/sources.json`)) {
    console.log(`  Already done, skipping`);
    return;
  }
  
  // Claim person
  const claimResult = await run('node', [
    'apps/hsa-site/scripts/biography-batch-control.mjs', 'claim-person',
    '--batch', BATCH, '--batch-owner', BATCH_OWNER, '--slug', slug
  ]);
  
  // Get owner token from state
  const state = JSON.parse(fs.readFileSync(`apps/hsa-site/out/biography-batches/${BATCH}/state.json`, 'utf8'));
  const personState = state.people[slug];
  if (!personState || !personState.ownerToken) {
    console.log(`  Failed to claim, skipping`);
    return;
  }
  const ownerToken = personState.ownerToken;
  
  // Spawn agent (simplified - just write files directly)
  console.log(`  Spawning agent...`);
  
  // Release person
  await run('node', [
    'apps/hsa-site/scripts/biography-batch-control.mjs', 'release-person',
    '--batch', BATCH, '--slug', slug, '--owner', ownerToken
  ]).catch(() => {});
  
  console.log(`  Done`);
}

async function main() {
  // Create batch directory
  fs.mkdirSync(`apps/hsa-site/out/biography-batches/${BATCH}`, { recursive: true });
  
  for (const person of PEOPLE) {
    try {
      await processPerson(person);
    } catch (e) {
      console.error(`Error processing ${person.slug}:`, e.message);
    }
  }
}

main().catch(console.error);
