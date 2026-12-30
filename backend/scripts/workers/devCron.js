// backend/scripts/workers/devCron.js
import db from '../../config/db.js'
import Logger from '../../utils/logger.js'

// Import jobs
import { processQueue as exportQueue } from './exportQueue.js'
import { importQueue } from './importQueue.js'
import { runAutoRecovery } from './autoRecoveryWorker.js'
import { runR2TrashCleanup } from './r2TrashWorker.js'

const EXPORT_INTERVAL = 10000 // 10s
const IMPORT_INTERVAL = 15000 // 15s
const R2_TRASH_INTERVAL = 60000 // 60s
const AUTO_RECOVERY_INTERVAL = 300000 // 5 menit

// Locks / Flags
let isExporting = false
let isImporting = false
let isCleaningR2Trash = false
let isRecovering = false

Logger.info('Unified Development Worker Started!', 'DEV_CRON')

// Wrapper runners
const runExport = async () => {
  if (isExporting) return
  isExporting = true
  try {
    await exportQueue()
  } catch (err) {
    Logger.error('Export Worker Error', err, 'DEV_CRON')
  } finally {
    isExporting = false
  }
}

const runImport = async () => {
  if (isImporting) return
  isImporting = true
  try {
    await importQueue()
  } catch (err) {
    Logger.error('Import Worker Error', err, 'DEV_CRON')
  } finally {
    isImporting = false
  }
}

const runR2Trash = async () => {
  if (isCleaningR2Trash) return
  isCleaningR2Trash = true
  try {
    await runR2TrashCleanup()
  } catch (err) {
    Logger.error('R2 Trash Worker Error', err, 'DEV_CRON')
  } finally {
    isCleaningR2Trash = false
  }
}

const runRecovery = async () => {
  if (isRecovering) return
  
  const currentHour = new Date().getHours()
  // Rush Hour check: 08:00 - 18:00 (8 <= hour < 18)
  if (currentHour >= 8 && currentHour < 18) {
    return // Skip execution during rush hour
  }

  isRecovering = true
  try {
    await runAutoRecovery()
  } catch (err) {
    Logger.error('Auto Recovery Worker Error', err, 'DEV_CRON')
  } finally {
    isRecovering = false
  }
}

// -----------------------------------------------------
// INIT & TIMERS DENGAN STAGGER/DELAY MITIGASI EVENT LOOP
// -----------------------------------------------------

// 2. Export Worker (Offset 3 detik dari boot/media)
setTimeout(() => {
  Logger.info('Memulai Interval Export Worker (tiap 10s)...', 'DEV_CRON')
  runExport() // Initial run
  setInterval(runExport, EXPORT_INTERVAL)
}, 3000)

// 3. Import Worker (Offset 6 detik dari boot/media)
setTimeout(() => {
  Logger.info('Memulai Interval Import Worker (tiap 15s)...', 'DEV_CRON')
  runImport() // Initial run
  setInterval(runImport, IMPORT_INTERVAL)
}, 6000)

// 4. Auto Recovery Worker (Offset 9 detik dari boot/media)
setTimeout(() => {
  Logger.info('Memulai Interval Auto-Recovery Worker (tiap 5 menit, di luar rush hour)...', 'DEV_CRON')
  runRecovery() // Initial run
  setInterval(runRecovery, AUTO_RECOVERY_INTERVAL)
}, 9000)

// 5. R2 Trash Worker (Offset 12 detik)
setTimeout(() => {
  Logger.info('Memulai Interval R2 Trash Worker (tiap 60s)...', 'DEV_CRON')
  runR2Trash() // Initial run
  setInterval(runR2Trash, R2_TRASH_INTERVAL)
}, 12000)

// -----------------------------------------------------
// GRACEFUL SHUTDOWN
// -----------------------------------------------------
function shutdown() {
  Logger.info('Menghentikan Unified Worker. Menutup pool koneksi...', 'DEV_CRON')
  if (db.pool) {
    db.pool.end()
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
