/** Lifecycle operations recorded for CLI and read-only admin views. */
export type OperationType = 'ACQUIRE' | 'VERIFY' | 'INSTALL' | 'ENABLE' | 'DISABLE' | 'UPGRADE' | 'REMOVE' | 'APPLY'

/** One append-only lifecycle operation. */
export interface OperationRecord {
  operationId: string
  type: OperationType
  extensionId: string
  version?: string
  digest?: string
  success: boolean
  code?: string
  message?: string
  createdAt: Date
}

/** In-memory append-only log used by the CLI and local tooling. */
export class OperationLog {
  private readonly records: OperationRecord[] = []
  /** Append one operation record. */
  add(record: Omit<OperationRecord, 'operationId' | 'createdAt'> & { operationId?: string }): OperationRecord {
    const entry: OperationRecord = {
      ...record,
      operationId: record.operationId ?? `op-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`,
      createdAt: new Date()
    }
    this.records.push(entry)
    return entry
  }
  /** Return a copy of recorded operations. */
  list(): ReadonlyArray<OperationRecord> {
    return [...this.records]
  }
}
